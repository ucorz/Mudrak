import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../core/hash';
import { remote, setup, utf8 } from '../../tests/support/sync-fixture';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { createSyncRecordStore } from '../storage/sync-records';
import { driveCopyName } from './conflict-names';
import { downloadProject, listRemoteProjects } from './remote-projects';
import { resolveConflict } from './resolve';

// What the review of the whole of M5 found (M5-R): names this device can't use, folder records
// shared between projects, Keep both twice in a minute, and duplicates on Drive.

const liveFolders = (t: Awaited<ReturnType<typeof setup>>, projectId: string) => {
  const folderId = t.fake.files().find(f => f.appProperties?.tsRole === 'project' && f.appProperties.tsProject === projectId)!.id;
  return t.fake.files().filter(f => f.appProperties?.tsRole === 'folder' && !f.trashed && f.parents?.includes(folderId)).map(f => f.name);
};

describe('M5 review: Drive names this device refuses', () => {
  it('a Drive folder renamed to a name this device refuses leaves later passes working', async () => {
    const t = await setup({ files: { 'main.typ': 'M', 'ch/one.typ': 'One' } });
    await t.sync();
    const folder = t.fake.files().find(f => f.appProperties?.tsRole === 'folder' && f.name === 'ch')!;
    await t.drive.updateMeta(folder.id, { name: 'ch\\old' });
    await expect(t.sync()).resolves.toBeTruthy();
    await expect(t.sync()).resolves.toBeTruthy();
    expect((await t.store.listFiles(t.project.id)).map(f => f.path).sort()).toEqual(['ch/one.typ', 'main.typ']);
  });

  it('a file made on Drive under a name this device refuses is left on Drive, and the pass goes on', async () => {
    const t = await setup();
    await t.sync();
    const folderId = (await t.store.getProject(t.project.id))!.sync.driveFolderId!;
    await t.drive.createFile({ name: 'a\\b.typ', parentId: folderId, appProperties: { tsRole: 'file', tsProject: t.project.id, tsFile: 'odd' }, bytes: utf8('odd') });
    await expect(t.sync()).resolves.toBeTruthy();
    expect((await t.store.listFiles(t.project.id)).map(f => f.path).sort()).toEqual(['main.typ', 'notes.typ']);
  });
});

describe('M5 review: folder records belong to their project', () => {
  it('an empty folder deleted in one project goes from Drive although another project has one of that name', async () => {
    const t = await setup({ folders: ['ch'] });
    const other = await t.store.createProject({ name: 'Other', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'O' }], folders: ['ch'] });
    await t.sync();
    await t.engine.syncProject(other.id);
    await t.store.trashPath(t.project.id, 'ch');
    await t.sync();
    await t.sync();
    expect(liveFolders(t, t.project.id)).toEqual([]);
    expect(liveFolders(t, other.id)).toEqual(['ch']);
  });
});

describe('M5 review: Keep both twice', () => {
  it('a second Keep both in the same minute keeps the first Drive copy', async () => {
    const t = await setup();
    await t.sync();
    const deps = { store: t.store, records: t.records, drive: t.drive, hash: sha256Hex, now: () => 5000, sleep: async () => undefined, random: () => 0, saveHistory: async () => undefined, markSafeCopy: async () => undefined, projectId: t.project.id };
    const clash = async (here: string, there: string) => {
      await t.store.writeText(t.project.id, 'main.typ', here);
      t.fake.editRemote(remote(t.fake, t.project.id).get('main.typ')!.id, utf8(there));
      const { conflicts } = await t.sync();
      await resolveConflict(conflicts[0], 'keep-both', deps);
    };
    await clash('here 1', 'there 1');
    await clash('here 2', 'there 2');
    const copy = driveCopyName('main.typ', new Date(5000));
    const texts = Object.fromEntries((await t.store.listFiles(t.project.id)).map(f => [f.path, f.text]));
    expect(texts[copy]).toBe('there 1');
    expect(Object.values(texts)).toContain('there 2');
  });
});

describe('M5 review: duplicates on Drive', () => {
  it('a download keeps one file per tsFile', async () => {
    const t = await setup();
    await t.sync();
    const main = remote(t.fake, t.project.id).get('main.typ')!;
    await t.drive.createFile({ name: 'main.typ', parentId: main.parents![0], appProperties: { ...main.appProperties! }, bytes: utf8('= Hello') });
    const db = await openMudrakDb(`mudrak-review-b-${Math.random()}`);
    const store = createIdbStore(db);
    const [p] = await listRemoteProjects(t.drive, new Set());
    await downloadProject(p, { drive: t.drive, store, records: createSyncRecordStore(db), hash: sha256Hex });
    expect((await store.listFiles(p.projectId)).map(f => f.path).sort()).toEqual(['main.typ', 'notes.typ']);
  });
});
