import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { fakeRoot, listPaths, makeUnreadable, putFile, readText, vanish } from '../../tests/support/fake-fs';
import { sha256Hex } from '../core/hash';
import { openMudrakDb } from './db';
import { PathExistsError } from './errors';
import { addFolderProject, forgetRemovedFolders, keepInTrash } from './folder-records';
import { createFolderStore } from './folder-store';

// A live folder (spec §7.5) on an in-memory disk, with its metadata in fake-indexeddb.
let n = 0;
async function folderProject(files: Record<string, string | Uint8Array> = {}, mainFile = '') {
  n += 1;
  const db = await openMudrakDb(`folder-store-${n}-${Math.random()}`);
  const root = fakeRoot();
  for (const [path, content] of Object.entries(files)) await putFile(root, path, content);
  const project = await addFolderProject(db, { name: 'Thesis', handle: root });
  if (mainFile) await db.put('projects', { ...project, mainFile });
  const store = createFolderStore(project.id, root, db);
  await store.scan();
  return { db, root, project, store, id: project.id };
}
const PNG = new Uint8Array([137, 80, 78, 71, 0, 1]);
const pathsOf = async (files: Promise<{ path: string }[]>) => (await files).map(f => f.path).sort();

describe('folder projects', () => {
  it('keeps a byte-order mark in the text, so the text gives back the bytes it was hashed from', async () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('@book{a}')]);
    const { store, id } = await folderProject({ 'refs.bib': bom });
    const file = (await store.listFiles(id)).find(f => f.path === 'refs.bib');
    expect(file?.text).toBe('\uFEFF@book{a}');
    expect(await sha256Hex(new TextEncoder().encode(file?.text ?? ''))).toBe(file?.sha256);
  });

  it('stores a folder project with its handle and no main file yet', async () => {
    const { db, project } = await folderProject();
    expect(project).toMatchObject({ name: 'Thesis', storage: 'folder', origin: 'folder', mainFile: '', sync: { enabled: false } });
    expect(await db.get('projects', project.id)).toEqual(project);
    expect(await db.get('handles', project.folderHandleKey ?? '')).toBeDefined();
  });

  it('forgets the handle and scan info of a project that is gone', async () => {
    const gone = await folderProject({ 'main.typ': '= A' });
    const { db } = gone;
    const keptRoot = fakeRoot();
    await putFile(keptRoot, 'a.typ', 'a');
    const kept = await addFolderProject(db, { name: 'Kept', handle: keptRoot });
    await createFolderStore(kept.id, keptRoot, db).scan();
    await db.delete('projects', gone.id);
    await forgetRemovedFolders(db);
    expect(await db.getAllKeys('handles')).toEqual([kept.folderHandleKey]);
    expect(await db.get('kv', `folderScan:${gone.id}`)).toBeUndefined();
    expect(await db.get('kv', `folderScan:${kept.id}`)).toBeDefined();
  });
});

describe('createFolderStore', () => {
  it('shows the files an import would take, as metadata only, and keeps their ids', async () => {
    const { db, store, id } = await folderProject({
      'main.typ': '= A', 'img/a.png': PNG, '.git/HEAD': 'ref', 'notes/.DS_Store': 'x', 'main.typ.crswap': 'half',
    });
    const first = await store.listFiles(id);
    expect(first.map(f => [f.path, f.kind]).sort()).toEqual([['img/a.png', 'binary'], ['main.typ', 'text']]);
    expect(await store.listFolders(id)).toEqual(['img', 'notes']);
    const records = await db.getAllFromIndex('files', 'byProject', id);
    expect(records.map(r => [r.path, r.text, r.blob]).sort()).toEqual([['img/a.png', undefined, undefined], ['main.typ', undefined, undefined]]);
    expect(await store.scan()).toEqual({ added: [], removed: [], changed: [] });
    expect((await store.listFiles(id)).map(f => f.id).sort()).toEqual(first.map(f => f.id).sort());
  });

  it('reports what changed on disk and updates the metadata', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': '= A', 'old.typ': 'x' });
    const before = await store.readFile(id, 'main.typ');
    await putFile(root, 'main.typ', '= Changed outside');
    await root.removeEntry('old.typ');
    await putFile(root, 'new.typ', 'n');
    expect(await store.scan()).toEqual({ added: ['new.typ'], removed: ['old.typ'], changed: ['main.typ'] });
    expect(await store.readFile(id, 'main.typ')).toMatchObject({ id: before?.id, text: '= Changed outside', size: 17, sha256: await sha256Hex('= Changed outside') });
    expect(await store.readFile(id, 'old.typ')).toBeUndefined();
  });

  it('reads text and binary content from disk', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': '= A', 'img/a.png': PNG });
    expect(await store.readFile(id, 'main.typ')).toMatchObject({ kind: 'text', text: '= A', size: 3, sha256: await sha256Hex('= A') });
    const image = await store.readFile(id, 'img/a.png');
    expect(image).toMatchObject({ kind: 'binary', size: 6, sha256: await sha256Hex(PNG) });
    expect(new Uint8Array(await (image?.blob ?? new Blob()).arrayBuffer())).toEqual(PNG);
    await putFile(root, 'main.typ', '= Newer');
    expect((await store.readFile(id, 'main.typ'))?.text).toBe('= Newer');
    await root.removeEntry('main.typ');
    expect(await pathsOf(store.listFiles(id))).toEqual(['img/a.png']);
  });

  it('writes text to disk, and only an outside change counts as changed on disk', async () => {
    const { db, root, store, id } = await folderProject({ 'main.typ': '= A' });
    expect(await store.writeText(id, 'main.typ', '= B')).toMatchObject({ path: 'main.typ', kind: 'text', text: '= B', size: 3, sha256: await sha256Hex('= B') });
    expect(await readText(root, 'main.typ')).toBe('= B');
    expect(await store.isChangedOnDisk('main.typ')).toBe(false);
    await store.writeText(id, 'ch/new.typ', 'n');
    expect(await readText(root, 'ch/new.typ')).toBe('n');
    await putFile(root, 'main.typ', '= C outside');
    expect(await store.isChangedOnDisk('main.typ')).toBe(true);
    const later = createFolderStore(id, root, db);
    expect(await later.isChangedOnDisk('ch/new.typ')).toBe(false);
    expect(await later.isChangedOnDisk('main.typ')).toBe(true);
  });

  it('counts a file deleted or added on disk as changed', async () => {
    const { root, store } = await folderProject({ 'main.typ': '= A' });
    await root.removeEntry('main.typ');
    await putFile(root, 'other.typ', 'o');
    expect(await store.isChangedOnDisk('main.typ')).toBe(true);
    expect(await store.isChangedOnDisk('other.typ')).toBe(true);
    expect(await store.isChangedOnDisk('never.typ')).toBe(false);
  });

  it('writes several files and keeps a given id', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': '= A' });
    await store.writeMany(id, [{ path: 'a.typ', text: 'a' }, { path: 'img/b.png', blob: new Blob([PNG]), id: 'given' }]);
    expect(await listPaths(root)).toEqual(['a.typ', 'img/b.png', 'main.typ']);
    expect((await store.readFile(id, 'img/b.png'))?.id).toBe('given');
  });

  it('moves a file on disk, keeping its id and the main file', async () => {
    const { db, root, store, id } = await folderProject({ 'main.typ': '= A', 'b.typ': 'b' }, 'main.typ');
    const before = await store.readFile(id, 'main.typ');
    await store.renamePath(id, 'main.typ', 'doc/paper.typ');
    expect(await listPaths(root)).toEqual(['b.typ', 'doc/paper.typ']);
    expect(await store.readFile(id, 'doc/paper.typ')).toMatchObject({ id: before?.id, text: '= A' });
    expect((await db.get('projects', id))?.mainFile).toBe('doc/paper.typ');
    expect(await store.isChangedOnDisk('doc/paper.typ')).toBe(false);
    await expect(store.renamePath(id, 'b.typ', 'doc/paper.typ')).rejects.toBeInstanceOf(PathExistsError);
  });

  it('moves every file of a renamed folder, hidden ones too', async () => {
    const { root, store, id } = await folderProject({ 'ch/a.typ': 'a', 'ch/.DS_Store': 'x', 'ch/sub/b.typ': 'b', 'main.typ': 'm' });
    await store.renamePath(id, 'ch', 'chapters');
    expect(await listPaths(root)).toEqual(['chapters/.DS_Store', 'chapters/a.typ', 'chapters/sub/b.typ', 'main.typ']);
    expect(await pathsOf(store.listFiles(id))).toEqual(['chapters/a.typ', 'chapters/sub/b.typ', 'main.typ']);
    expect(await store.listFolders(id)).toEqual(['chapters', 'chapters/sub']);
  });

  it('keeps a trashed file in Trash and writes it back on restore', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': '= A', 'notes.typ': 'keep me' });
    const notes = await store.readFile(id, 'notes.typ');
    await store.trashPath(id, 'notes.typ');
    expect(await listPaths(root)).toEqual(['main.typ']);
    expect(await store.listTrashedFiles(id)).toMatchObject([{ id: notes?.id, path: 'notes.typ', text: 'keep me' }]);
    expect(await store.restorePath(id, notes?.id ?? '')).toBe('notes.typ');
    expect(await readText(root, 'notes.typ')).toBe('keep me');
    expect(await store.listTrashedFiles(id)).toEqual([]);
    expect(await store.readFile(id, 'notes.typ')).toMatchObject({ id: notes?.id, text: 'keep me' });
    expect(await store.isChangedOnDisk('notes.typ')).toBe(false);
    await store.trashPath(id, 'notes.typ');
    await store.writeText(id, 'notes.typ', 'new');
    expect(await store.restorePath(id, notes?.id ?? '')).toBe('notes (2).typ');
  });

  it('trashing a folder leaves the files Mudrak doesn\'t show', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': 'm', 'drafts/a.typ': 'a', 'drafts/.DS_Store': 'x', 'drafts/.git/HEAD': 'ref', 'old/b.typ': 'b', 'old/._b.typ': 'x' });
    await store.trashPath(id, 'drafts');
    await store.trashPath(id, 'old');
    expect(await listPaths(root)).toEqual(['drafts/.git/HEAD', 'main.typ']);
    await expect(root.getDirectoryHandle('old')).rejects.toMatchObject({ name: 'NotFoundError' });
    expect(await pathsOf(store.listTrashedFiles(id))).toEqual(['drafts/a.typ', 'old/b.typ']);
  });

  it('creates a folder on disk and refuses a taken name', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': '= A' });
    await store.createFolder(id, 'figures');
    expect(await store.listFolders(id)).toEqual(['figures']);
    await expect(root.getDirectoryHandle('figures')).resolves.toBeDefined();
    await expect(store.createFolder(id, 'figures')).rejects.toBeInstanceOf(PathExistsError);
    await expect(store.createFolder(id, 'main.typ')).rejects.toBeInstanceOf(PathExistsError);
  });

  it('refuses paths outside the folder', async () => {
    const { store, id } = await folderProject({ 'main.typ': '= A' });
    for (const path of ['../evil.typ', '/abs.typ', 'a//b.typ', 'C:/x.typ']) await expect(store.writeText(id, path, 'x'), path).rejects.toThrow('Unsafe path');
    await expect(store.renamePath(id, 'main.typ', '../out.typ')).rejects.toThrow('Unsafe path');
  });

  it('keeps what it knew when a scan can\'t be stored', async () => {
    const { db, root, store } = await folderProject({ 'main.typ': '= A' });
    await putFile(root, 'main.typ', '= Changed outside');
    const real = db.transaction.bind(db);
    // Every write transaction is aborted, as a full disk would. The spy is wrapped by idb again, so the
    // inner transaction's own `done` is handled here.
    const failing = vi.spyOn(db, 'transaction').mockImplementation(((stores: never, mode?: IDBTransactionMode) => {
      const tx = real(stores, mode);
      if (mode === 'readwrite') {
        tx.done.catch(() => undefined);
        queueMicrotask(() => tx.abort());
      }
      return tx;
    }) as unknown as typeof db.transaction);
    await expect(store.scan()).rejects.toBeDefined();
    failing.mockRestore();
    expect(await store.isChangedOnDisk('main.typ')).toBe(true);
  });

  it('writes nothing for a scan that finds nothing', async () => {
    const { db, store } = await folderProject({ 'main.typ': '= A' });
    const transactions = vi.spyOn(db, 'transaction');
    expect(await store.scan()).toEqual({ added: [], removed: [], changed: [] });
    expect(transactions.mock.calls.filter(([, mode]) => mode === 'readwrite')).toEqual([]);
  });

  it('leaves out a file it can\'t read instead of failing', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': '= A', 'b.typ': 'b' });
    await putFile(root, 'locked.typ', 'secret');
    await makeUnreadable(root, 'locked.typ');
    await makeUnreadable(root, 'b.typ');
    expect(await store.scan()).toEqual({ added: [], removed: [], changed: [] });
    expect(await pathsOf(store.listFiles(id))).toEqual(['main.typ']);
    expect(await store.readFile(id, 'b.typ')).toBeUndefined();
  });

  it('skips a folder deleted while it is walked', async () => {
    const { root, store } = await folderProject({ 'main.typ': 'm', 'tmp/x.typ': 'x' });
    await vanish(root, 'tmp');
    expect(await store.scan()).toEqual({ added: [], removed: ['tmp/x.typ'], changed: [] });
  });

  it('leaves what the browser doesn\'t list in a renamed folder, and the folder with it', async () => {
    const { root, store, id } = await folderProject({ 'ch/a.typ': 'a', 'ch/~hidden-link.bib': 'ref' });
    await store.renamePath(id, 'ch', 'chapters');
    expect(await listPaths(root)).toEqual(['chapters/a.typ']);
    expect(await readText(root, 'ch/~hidden-link.bib')).toBe('ref');
  });

  it('trashing a folder keeps it when it holds what the browser doesn\'t list', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': 'm', 'drafts/a.typ': 'a', 'drafts/~hidden-x': 'x' });
    await store.trashPath(id, 'drafts');
    expect(await readText(root, 'drafts/~hidden-x')).toBe('x');
    expect(await pathsOf(store.listTrashedFiles(id))).toEqual(['drafts/a.typ']);
  });

  it('refuses to write over a file on disk that Mudrak doesn\'t show', async () => {
    const { root, store, id } = await folderProject({ 'main.typ': 'm', 'notes/.DS_Store': 'x' });
    await expect(store.writeText(id, 'notes/.DS_Store', 'y')).rejects.toBeInstanceOf(PathExistsError);
    await expect(store.writeMany(id, [{ path: 'a.typ', text: 'a' }, { path: 'notes/.DS_Store', text: 'y' }])).rejects.toBeInstanceOf(PathExistsError);
    expect(await readText(root, 'notes/.DS_Store')).toBe('x');
    expect(await readText(root, 'a.typ')).toBeUndefined();
  });

  it('puts a version in Trash without touching the disk', async () => {
    const { db, root, store, id } = await folderProject({ 'main.typ': '= A' });
    const entry = await keepInTrash(db, id, 'lost.typ', { text: 'mine' });
    expect(await store.listTrashedFiles(id)).toMatchObject([{ id: entry.id, path: 'lost.typ', text: 'mine' }]);
    expect(await listPaths(root)).toEqual(['main.typ']);
  });
});
