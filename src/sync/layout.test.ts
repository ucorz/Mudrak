import { describe, expect, it } from 'vitest';
import type { TypstManifest } from '../core/manifest';
import type { Project } from '../core/types';
import { createFakeDrive, type FakeDrive } from '../../tests/support/fake-drive';
import { createDriveClient } from './drive-client';
import { FOLDER_MIME } from './drive-http';
import { ensureFolderPath, ensureLayout, ensureProjectFolder, readManifest, writeManifest } from './layout';

const setup = () => {
  const fake = createFakeDrive();
  const drive = createDriveClient({ fetch: fake.fetch, getToken: () => 'token', sleep: async () => undefined, random: () => 0 });
  return { fake, drive };
};
const creates = (fake: FakeDrive) => fake.requests().filter(r => r.method === 'POST').length;
const project = (id: string, name: string): Project => ({
  id, name, mainFile: 'main.typ', storage: 'idb', createdAt: 1, updatedAt: 2, origin: 'new', sync: { enabled: true }, typstVersion: '0.14.2',
});
const manifest = (projectId: string, name: string): TypstManifest => ({
  schema: 1, projectId, name, mainFile: 'main.typ', typstVersion: '0.14.2', appVersion: '0.5.0', updatedAt: 2,
  files: [{ fileId: 'f1', path: 'main.typ', sha256: 'ab', size: 3, modifiedAt: 1 }],
});

describe('ensureLayout', () => {
  it('creates Mudrak, Projects and Backups with their roles once', async () => {
    const { fake, drive } = setup();
    const layout = await ensureLayout(drive);
    const folders = fake.files();
    expect(folders.map(f => [f.name, f.appProperties?.tsRole, f.mimeType])).toEqual([
      ['Mudrak', 'root', FOLDER_MIME], ['Projects', 'projects', FOLDER_MIME], ['Backups', 'backups', FOLDER_MIME],
    ]);
    expect(folders.find(f => f.id === layout.projectsId)?.parents).toEqual([layout.rootId]);
    expect(folders.find(f => f.id === layout.backupsId)?.parents).toEqual([layout.rootId]);
    const before = creates(fake);
    expect(await ensureLayout(drive)).toEqual(layout);
    expect(creates(fake)).toBe(before);
  });

  it('creates only what is missing', async () => {
    const { fake, drive } = setup();
    const layout = await ensureLayout(drive);
    fake.trashRemote(layout.backupsId);
    const again = await ensureLayout(drive);
    expect([again.rootId, again.projectsId]).toEqual([layout.rootId, layout.projectsId]);
    expect(again.backupsId).not.toBe(layout.backupsId);
    expect(fake.files().filter(f => !f.trashed).map(f => f.name)).toEqual(['Mudrak', 'Projects', 'Backups']);
  });
});

describe('ensureProjectFolder', () => {
  it('finds the folder by tsProject after a rename in Drive, and renames it back', async () => {
    const { fake, drive } = setup();
    const layout = await ensureLayout(drive);
    const made = await ensureProjectFolder(drive, layout, project('p1', 'Thesis'));
    expect([made.name, made.parents, made.appProperties]).toEqual(['Thesis', [layout.projectsId], { tsRole: 'project', tsProject: 'p1' }]);
    await drive.updateMeta(made.id, { name: 'Renamed in Drive' });
    const before = creates(fake);
    const found = await ensureProjectFolder(drive, layout, project('p1', 'Thesis'));
    expect([found.id, found.name]).toEqual([made.id, 'Thesis']);
    expect(creates(fake)).toBe(before);
  });

  it('renames the folder when the project was renamed here', async () => {
    const { drive } = setup();
    const layout = await ensureLayout(drive);
    const made = await ensureProjectFolder(drive, layout, project('p1', 'Thesis'));
    const renamed = await ensureProjectFolder(drive, layout, project('p1', 'Thesis, final'));
    expect([renamed.id, renamed.name]).toEqual([made.id, 'Thesis, final']);
  });

  it('gives two projects with the same name two folders', async () => {
    const { drive } = setup();
    const layout = await ensureLayout(drive);
    const a = await ensureProjectFolder(drive, layout, project('p1', 'Notes'));
    const b = await ensureProjectFolder(drive, layout, project('p2', 'Notes'));
    expect(a.id).not.toBe(b.id);
    expect((await ensureProjectFolder(drive, layout, project('p2', 'Notes'))).id).toBe(b.id);
  });
});

describe('ensureFolderPath', () => {
  it("creates a and a/b once and returns a/b's id", async () => {
    const { fake, drive } = setup();
    const layout = await ensureLayout(drive);
    const folder = await ensureProjectFolder(drive, layout, project('p1', 'Thesis'));
    const known = new Map<string, string>();
    const id = await ensureFolderPath(drive, folder.id, 'p1', 'a/b', known);
    const a = fake.files().find(f => f.name === 'a');
    const b = fake.files().find(f => f.name === 'b');
    expect(id).toBe(b?.id);
    expect([a?.parents, b?.parents]).toEqual([[folder.id], [a?.id]]);
    expect([a?.appProperties, b?.appProperties]).toEqual([{ tsRole: 'folder', tsProject: 'p1' }, { tsRole: 'folder', tsProject: 'p1' }]);
    expect(known).toEqual(new Map([['a', a?.id], ['a/b', id]]));
    const before = fake.requests().length;
    expect(await ensureFolderPath(drive, folder.id, 'p1', 'a/b', known)).toBe(id);
    expect(fake.requests().length).toBe(before);
    // Without the map, the folders are found in Drive rather than made again.
    const created = creates(fake);
    expect(await ensureFolderPath(drive, folder.id, 'p1', 'a/b', new Map())).toBe(id);
    expect(creates(fake)).toBe(created);
  });

  it("'' is the project folder", async () => {
    const { drive } = setup();
    expect(await ensureFolderPath(drive, 'folder-1', 'p1', '', new Map())).toBe('folder-1');
  });
});

describe('manifest', () => {
  it('writeManifest then readManifest round-trips; writing twice updates one file', async () => {
    const { fake, drive } = setup();
    const layout = await ensureLayout(drive);
    const folder = await ensureProjectFolder(drive, layout, project('p1', 'Thesis'));
    expect(await readManifest(drive, 'p1')).toBeNull();
    const first = await writeManifest(drive, folder.id, manifest('p1', 'Thesis'));
    expect([first.name, first.parents, first.appProperties]).toEqual(['.typst-manifest.json', [folder.id], { tsRole: 'manifest', tsProject: 'p1' }]);
    expect(await readManifest(drive, 'p1')).toEqual(manifest('p1', 'Thesis'));
    const second = await writeManifest(drive, folder.id, manifest('p1', 'Thesis 2'), first);
    const third = await writeManifest(drive, folder.id, manifest('p1', 'Thesis 3'));
    expect([second.id, third.id]).toEqual([first.id, first.id]);
    expect(fake.files().filter(f => f.name === '.typst-manifest.json')).toHaveLength(1);
    expect((await readManifest(drive, 'p1'))?.name).toBe('Thesis 3');
    expect(await readManifest(drive, 'p2')).toBeNull();
  });

  it("readManifest gives null for a manifest that isn't one", async () => {
    const { fake, drive } = setup();
    const layout = await ensureLayout(drive);
    const folder = await ensureProjectFolder(drive, layout, project('p1', 'Thesis'));
    const written = await writeManifest(drive, folder.id, manifest('p1', 'Thesis'));
    fake.editRemote(written.id, new TextEncoder().encode('{"schema":2}'));
    expect(await readManifest(drive, 'p1')).toBeNull();
    fake.editRemote(written.id, new TextEncoder().encode('not json'));
    expect(await readManifest(drive, 'p1')).toBeNull();
  });
});
