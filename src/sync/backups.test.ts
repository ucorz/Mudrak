import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../core/hash';
import { createZip, extractZip } from '../import/zip-core';
import type { ZipClient } from '../import/zip-client';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { createFakeDrive } from '../../tests/support/fake-drive';
import { backupFileName, restoredName } from './backup-format';
import { BackupCorruptError, createBackups } from './backups';
import { createDriveClient } from './drive-client';

// The zip worker's work, done in this process.
const zip: ZipClient = {
  create: async files => createZip(files),
  extract: async buffer => extractZip(new Uint8Array(buffer)),
  scanPackage: async () => ({ imports: [], unpackedBytes: 0, unsafe: [] }),
  dispose: () => undefined,
};

async function setup() {
  const store = createIdbStore(await openMudrakDb(`mudrak-backups-${Math.random()}`));
  const fake = createFakeDrive();
  const drive = createDriveClient({ fetch: fake.fetch, getToken: () => 'token', sleep: async () => undefined, random: () => 0 });
  const clock = { now: Date.UTC(2026, 11, 5, 14, 30, 0) };
  const confirmed = { value: false };
  const safeCopies: string[] = [];
  const backups = createBackups({
    drive, store, zip, hash: sha256Hex, now: () => clock.now, appVersion: '0.5.0', typstVersion: '0.14.2',
    retentionConfirmed: () => confirmed.value, markSafeCopy: async id => { safeCopies.push(id); },
  });
  const project = await store.createProject({ name: 'Academic Paper', origin: 'new', mainFile: 'paper.typ', files: [{ path: 'paper.typ', text: '= Paper' }, { path: 'main.typ', text: '= Not the main file' }, { path: 'chapters/a.typ', text: 'A' }] });
  const texts = async (id: string) => Object.fromEntries((await store.listFiles(id)).map(f => [f.path, f.text]));
  return { store, fake, backups, clock, confirmed, safeCopies, project, texts };
}

describe('backups on Drive', () => {
  it('build then upload stores the zip in Backups/<slug>/, and a second upload reuses that folder', async () => {
    const t = await setup();
    const zipped = await t.backups.build(t.project.id);
    expect(zipped.name).toBe(backupFileName('academic-paper', new Date(t.clock.now)));
    const first = await t.backups.upload(t.project.id, zipped);
    const backupsFolder = t.fake.files().find(f => f.appProperties?.tsRole === 'backups')!;
    const folders = () => t.fake.files().filter(f => f.appProperties?.tsRole === 'backup-folder');
    expect(folders().map(f => [f.name, f.parents, f.appProperties])).toEqual([['academic-paper', [backupsFolder.id], { tsRole: 'backup-folder', tsProject: t.project.id }]]);
    expect([first.parents, first.appProperties]).toEqual([[folders()[0].id], { tsRole: 'backup', tsProject: t.project.id }]);
    expect(t.fake.content(first.id)).toEqual(zipped.bytes);
    expect(t.safeCopies).toEqual([t.project.id]);
    t.clock.now += 60_000;
    await t.backups.upload(t.project.id, await t.backups.build(t.project.id));
    expect(folders()).toHaveLength(1);
  });

  it('list is newest first', async () => {
    const t = await setup();
    for (let i = 0; i < 3; i++) {
      await t.backups.upload(t.project.id, await t.backups.build(t.project.id));
      t.clock.now += 60_000;
    }
    const names = (await t.backups.list(t.project.id)).map(f => f.name);
    expect(names).toEqual([...names].sort().reverse());
    expect(names).toHaveLength(3);
  });

  it('retention trashes the oldest beyond 20, and only once the user confirmed it', async () => {
    const t = await setup();
    for (let i = 0; i < 21; i++) {
      await t.backups.upload(t.project.id, await t.backups.build(t.project.id));
      t.clock.now += 60_000;
    }
    const oldest = (await t.backups.list(t.project.id)).at(-1)!;
    expect(await t.backups.applyRetention(t.project.id)).toBe(0);
    t.confirmed.value = true;
    expect(await t.backups.applyRetention(t.project.id)).toBe(1);
    const left = await t.backups.list(t.project.id);
    expect(left).toHaveLength(20);
    expect(left.some(f => f.id === oldest.id)).toBe(false);
  });

  it('remove sends a backup to the Drive bin', async () => {
    const t = await setup();
    const up = await t.backups.upload(t.project.id, await t.backups.build(t.project.id));
    await t.backups.remove(up.id);
    expect(await t.backups.list(t.project.id)).toEqual([]);
  });
});

describe('restoring a backup', () => {
  it('a project backup becomes a new project with the same files and main file; the original stays', async () => {
    const t = await setup();
    const [id] = await t.backups.restoreBytes((await t.backups.build(t.project.id)).bytes);
    const restored = await t.store.getProject(id);
    expect([restored?.name, restored?.mainFile]).toEqual([restoredName('Academic Paper', new Date(t.clock.now)), 'paper.typ']);
    expect(await t.texts(id)).toEqual(await t.texts(t.project.id));
    expect((await t.store.listProjects()).map(p => p.id).sort()).toEqual([t.project.id, id].sort());
  });

  it('an all-projects backup creates one project per folder', async () => {
    const t = await setup();
    const notes = await t.store.createProject({ name: 'Notes', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '= Notes' }] });
    const zipped = await t.backups.build('all');
    expect(zipped.name).toBe(backupFileName('all', new Date(t.clock.now)));
    const ids = await t.backups.restoreBytes(zipped.bytes);
    const restored = await Promise.all(ids.map(id => t.store.getProject(id)));
    expect(restored.map(p => p?.name).sort()).toEqual([restoredName('Academic Paper', new Date(t.clock.now)), restoredName('Notes', new Date(t.clock.now))]);
    const paper = restored.find(p => p?.name.startsWith('Academic'))!;
    expect(await t.texts(paper.id)).toEqual(await t.texts(t.project.id));
    const notesCopy = restored.find(p => p?.name.startsWith('Notes'))!;
    expect(await t.texts(notesCopy.id)).toEqual(await t.texts(notes.id));
  });

  it('a damaged backup is refused with the file that is wrong, and nothing is added', async () => {
    const t = await setup();
    const { files } = extractZip((await t.backups.build(t.project.id)).bytes);
    const tampered = createZip(files.map(f => (f.path === 'chapters/a.typ' ? { ...f, bytes: new TextEncoder().encode('changed') } : f)));
    const err: unknown = await t.backups.restoreBytes(tampered).catch(e => e);
    expect(err).toBeInstanceOf(BackupCorruptError);
    expect((err as BackupCorruptError).path).toBe('chapters/a.typ');
    expect(await t.store.listProjects()).toHaveLength(1);
    const broken = await t.backups.restoreBytes(new Uint8Array([1, 2, 3])).catch(e => e);
    expect(broken).toBeInstanceOf(BackupCorruptError);
    expect((broken as BackupCorruptError).path).toBe('');
    expect(await t.store.listProjects()).toHaveLength(1);
  });
});
