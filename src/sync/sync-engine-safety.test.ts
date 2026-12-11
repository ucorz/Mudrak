import { describe, expect, it } from 'vitest';
import type { ProjectStore } from '../storage/project-store';
import { remote, remoteText, setup, utf8 } from '../../tests/support/sync-fixture';
import { driveCopyName } from './conflict-names';

// What the review of M5-T06 found could lose or tangle a user's files: a store that can't list its
// files, a project folder made again in Drive, typing during a pass, the order of a pass's steps,
// swapped names and folders going back and forth between devices.

const folderNames = (fake: Parameters<typeof remote>[0]) =>
  fake.files().filter(f => f.appProperties?.tsRole === 'folder' && !f.trashed).map(f => f.name).sort();

describe('sync engine: a store that shows less than it holds', () => {
  it('a store that lists no files where records exist refuses the pass and changes nothing', async () => {
    let blind = false;
    const t = await setup({ wrap: s => ({ ...s, listFiles: async id => (blind ? [] : s.listFiles(id)), listFolders: async id => (blind ? [] : s.listFolders(id)) }) });
    await t.sync();
    blind = true;
    const before = t.fake.files().filter(f => !f.trashed).length;
    await expect(t.sync()).rejects.toThrow();
    expect(t.fake.files().filter(f => !f.trashed)).toHaveLength(before);
    expect(remoteText(t.fake, t.project.id, 'notes.typ')).toBe('Notes');
  });

  it("a live folder's file it can't read is left alone, not deleted on Drive", async () => {
    let hide = false;
    const t = await setup({
      wrap: s => ({
        ...s,
        getProject: async id => { const p = await s.getProject(id); return p && { ...p, storage: 'folder' }; },
        listFiles: async id => (await s.listFiles(id)).filter(f => !hide || f.path !== 'notes.typ'),
      }),
    });
    await t.sync();
    hide = true;
    const result = await t.sync();
    expect(result.trashedRemote).toBe(0);
    expect(remote(t.fake, t.project.id).has('notes.typ')).toBe(true);
  });
});

describe('sync engine: Drive starts again', () => {
  it('a project folder made again in Drive gets every file, and nothing here goes to Trash', async () => {
    const t = await setup();
    await t.sync();
    t.fake.trashRemote((await t.store.getProject(t.project.id))!.sync.driveFolderId!);
    const result = await t.sync();
    expect([result.createdRemote, result.trashedLocal]).toEqual([2, 0]);
    expect((await t.store.listFiles(t.project.id)).map(f => f.path).sort()).toEqual(['main.typ', 'notes.typ']);
    expect(remoteText(t.fake, t.project.id, 'main.typ')).toBe('= Hello');
  });
});

describe('sync engine: typing during a pass', () => {
  // Keystrokes saved while the pass runs: the first read of main.typ inside the pass finds them.
  const typing = () => {
    let armed = false;
    const wrap = (s: ProjectStore): ProjectStore => ({
      ...s,
      readFile: async (id, path) => {
        if (armed && path === 'main.typ') {
          armed = false;
          await s.writeText(id, path, '= Typed during the pass');
        }
        return s.readFile(id, path);
      },
    });
    return { wrap, arm: () => { armed = true; } };
  };

  it('a pull of a file typed in meanwhile becomes a conflict, and the typing stays', async () => {
    const k = typing();
    const t = await setup({ wrap: k.wrap });
    await t.sync();
    t.fake.editRemote(remote(t.fake, t.project.id).get('main.typ')!.id, utf8('= From Drive'));
    k.arm();
    const result = await t.sync();
    expect(result.pulled).toBe(0);
    expect(result.conflicts.map(c => [c.path, c.kind])).toEqual([['main.typ', 'content']]);
    expect((await t.store.readFile(t.project.id, 'main.typ'))?.text).toBe('= Typed during the pass');
    expect(remoteText(t.fake, t.project.id, 'main.typ')).toBe('= From Drive');
  });

  it('a file typed in meanwhile is not moved to Trash for a Drive delete', async () => {
    const k = typing();
    const t = await setup({ wrap: k.wrap });
    await t.sync();
    t.fake.trashRemote(remote(t.fake, t.project.id).get('main.typ')!.id);
    k.arm();
    const result = await t.sync();
    expect(result.trashedLocal).toBe(0);
    expect(result.conflicts.map(c => [c.path, c.kind])).toEqual([['main.typ', 'deleted-other']]);
    expect((await t.store.readFile(t.project.id, 'main.typ'))?.text).toBe('= Typed during the pass');
  });
});

describe('sync engine: paths between devices', () => {
  it('a file renamed away on Drive frees its old name for a new file from Drive', async () => {
    const t = await setup();
    await t.sync();
    const folderId = (await t.store.getProject(t.project.id))!.sync.driveFolderId!;
    await t.drive.updateMeta(remote(t.fake, t.project.id).get('main.typ')!.id, { name: 'old.typ' });
    await t.drive.createFile({ name: 'main.typ', parentId: folderId, appProperties: { tsRole: 'file', tsProject: t.project.id, tsFile: 'new-main' }, bytes: utf8('= New main') });
    await t.sync();
    const files = await t.store.listFiles(t.project.id);
    expect(files.map(f => f.path).sort()).toEqual(['main.typ', 'notes.typ', 'old.typ']);
    expect(files.find(f => f.path === 'main.typ')?.id).toBe('new-main');
  });

  it('names swapped on Drive are swapped here too, and stay swapped', async () => {
    const t = await setup();
    await t.sync();
    const ids = { main: await t.idOf('main.typ'), notes: await t.idOf('notes.typ') };
    const on = remote(t.fake, t.project.id);
    await t.drive.updateMeta(on.get('main.typ')!.id, { name: 'swap.tmp' });
    await t.drive.updateMeta(on.get('notes.typ')!.id, { name: 'main.typ' });
    await t.drive.updateMeta(on.get('main.typ')!.id, { name: 'notes.typ' });
    const result = await t.sync();
    expect([result.moved, result.bothRenamed]).toEqual([2, []]);
    expect((await t.store.readFile(t.project.id, 'notes.typ'))?.id).toBe(ids.main);
    expect((await t.store.readFile(t.project.id, 'main.typ'))?.id).toBe(ids.notes);
    expect(remoteText(t.fake, t.project.id, 'main.typ')).toBe('Notes');
    expect((await t.sync()).moved).toBe(0);
  });

  it('a Drive rename onto a path taken here keeps the names from this device, and later passes still work', async () => {
    const t = await setup({ files: { 'main.typ': 'M', 'notes.typ': 'N' }, folders: ['figures'] });
    await t.sync();
    await t.drive.updateMeta(remote(t.fake, t.project.id).get('notes.typ')!.id, { name: 'figures' });
    await t.sync();
    expect((await t.store.listFiles(t.project.id)).map(f => f.path).sort()).toEqual(['main.typ', 'notes.typ']);
    expect(remote(t.fake, t.project.id).has('notes.typ')).toBe(true);
    await expect(t.sync()).resolves.toBeTruthy();
  });
});

describe('sync engine: a name used on both devices', () => {
  it('a file from Drive at a path this device uses for another file arrives as a Drive copy, on both sides', async () => {
    const t = await setup();
    await t.sync();
    const folderId = (await t.store.getProject(t.project.id))!.sync.driveFolderId!;
    await t.store.writeText(t.project.id, 'x.typ', 'made here');
    await t.drive.createFile({ name: 'x.typ', parentId: folderId, appProperties: { tsRole: 'file', tsProject: t.project.id, tsFile: 'made-there' }, bytes: utf8('made there') });
    await t.sync();
    const copy = driveCopyName('x.typ', new Date(5000));
    expect((await t.store.readFile(t.project.id, 'x.typ'))?.text).toBe('made here');
    expect((await t.store.readFile(t.project.id, copy))?.id).toBe('made-there');
    expect(remoteText(t.fake, t.project.id, copy)).toBe('made there');
    expect(remoteText(t.fake, t.project.id, 'x.typ')).toBe('made here');
    expect((await t.sync()).moved).toBe(0);
  });
});

describe('sync engine: folders between devices', () => {
  it('an empty folder made on Drive is made here, and one deleted on Drive goes here too', async () => {
    const t = await setup();
    await t.sync();
    const folderId = (await t.store.getProject(t.project.id))!.sync.driveFolderId!;
    const made = await t.drive.createFolder('drafts', folderId, { tsRole: 'folder', tsProject: t.project.id });
    await t.sync();
    expect(await t.store.listFolders(t.project.id)).toContain('drafts');
    await t.sync();
    expect(folderNames(t.fake)).toEqual(['drafts']);
    t.fake.trashRemote(made.id);
    await t.sync();
    expect(await t.store.listFolders(t.project.id)).not.toContain('drafts');
    await t.sync();
    expect(folderNames(t.fake)).toEqual([]);
  });

  it('an empty folder deleted here goes from Drive, and is not made again', async () => {
    const t = await setup({ folders: ['figures'] });
    await t.sync();
    await t.store.trashPath(t.project.id, 'figures');
    await t.sync();
    await t.sync();
    expect(folderNames(t.fake)).toEqual([]);
    expect(t.fake.files().filter(f => f.name === 'figures')).toHaveLength(1);
  });
});
