import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENGINE } from '../core/constants';
import { sha256Hex } from '../core/hash';
import { openMudrakDb } from './db';
import { PathExistsError, StorageFullError } from './errors';
import { createIdbStore } from './idb-store';
import type { ProjectStore } from './project-store';

let n = 0;
const fresh = async () => {
  n += 1;
  const db = await openMudrakDb(`mudrak-test-${n}-${Math.random()}`);
  return { db, store: createIdbStore(db) };
};
const at = (ms: number) => vi.spyOn(Date, 'now').mockReturnValue(ms);
const DAY = 86_400_000;
const make = (store: ProjectStore, paths: string[], name = 'P') =>
  store.createProject({ name, origin: 'new', mainFile: paths[0], files: paths.map(path => ({ path, text: path })) });
const pathsOf = async (store: ProjectStore, id: string) => (await store.listFiles(id)).map(f => f.path).sort();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('IndexedDB project store', () => {
  it('createProject stores project and files together', async () => {
    const { store } = await fresh();
    const project = await store.createProject({
      name: 'Paper', origin: 'template', mainFile: 'main.typ',
      files: [{ path: 'main.typ', text: '= Hi' }, { path: 'img/a.svg', blob: new Blob(['<svg/>'], { type: 'image/svg+xml' }) }],
      folders: ['empty'],
    });
    expect(project).toMatchObject({ name: 'Paper', origin: 'template', mainFile: 'main.typ', storage: 'idb', sync: { enabled: false }, typstVersion: ENGINE.typstVersion });
    expect(await store.getProject(project.id)).toEqual(project);
    const files = await store.listFiles(project.id);
    expect(files.map(f => [f.path, f.kind]).sort()).toEqual([['img/a.svg', 'binary'], ['main.typ', 'text']]);
    const main = await store.readFile(project.id, 'main.typ');
    expect(main).toMatchObject({ projectId: project.id, kind: 'text', text: '= Hi', size: 4, sha256: await sha256Hex('= Hi') });
  });

  it('createProject is atomic', async () => {
    const { store } = await fresh();
    await expect(store.createProject({
      name: 'Bad', origin: 'import', mainFile: 'main.typ',
      files: [{ path: 'main.typ', text: 'ok' }, { path: '../escape.typ', text: 'no' }],
    })).rejects.toThrow();
    expect(await store.listProjects()).toEqual([]);
  });

  it('createProject writes nothing when a write inside its transaction fails', async () => {
    const { store } = await fresh();
    await expect(store.createProject({
      name: 'Twins', origin: 'import', mainFile: 'a.typ',
      files: [{ path: 'a.typ', text: 'a', id: 'same' }, { path: 'b.typ', text: 'b', id: 'same' }],
    })).rejects.toThrow();
    expect(await store.listProjects()).toEqual([]);
  });

  it('writeText updates sha256, size and updatedAt', async () => {
    const { store } = await fresh();
    at(1000);
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'a' }] });
    const before = await store.readFile(project.id, 'main.typ');
    at(2000);
    const after = await store.writeText(project.id, 'main.typ', 'héllo');
    expect(after).toMatchObject({ id: before?.id, text: 'héllo', size: 6, sha256: await sha256Hex('héllo'), updatedAt: 2000 });
    expect(await store.readFile(project.id, 'main.typ')).toEqual(after);
    expect((await store.getProject(project.id))?.updatedAt).toBe(2000);
  });

  it('writeText creates a file that does not exist yet', async () => {
    const { store } = await fresh();
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }] });
    const added = await store.writeText(project.id, 'chapters/one.typ', 'One');
    expect(added).toMatchObject({ path: 'chapters/one.typ', kind: 'text', projectId: project.id });
    expect((await store.listFiles(project.id)).map(f => f.path).sort()).toEqual(['chapters/one.typ', 'main.typ']);
  });

  it('listProjects orders by updatedAt desc', async () => {
    const { store } = await fresh();
    at(1000);
    const a = await store.createProject({ name: 'A', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }] });
    at(2000);
    const b = await store.createProject({ name: 'B', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }] });
    expect((await store.listProjects()).map(p => p.name)).toEqual(['B', 'A']);
    at(3000);
    await store.writeText(a.id, 'main.typ', 'edited');
    expect((await store.listProjects()).map(p => p.id)).toEqual([a.id, b.id]);
  });

  it('updateProject changes the allowed fields', async () => {
    const { store } = await fresh();
    const project = await store.createProject({ name: 'Old', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }] });
    const updated = await store.updateProject(project.id, { name: 'New', mainFile: 'other.typ' });
    expect(updated).toMatchObject({ id: project.id, name: 'New', mainFile: 'other.typ' });
    await expect(store.updateProject('missing', { name: 'x' })).rejects.toThrow();
  });

  it('readFile returns undefined for a missing path', async () => {
    const { store } = await fresh();
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }] });
    expect(await store.readFile(project.id, 'nope.typ')).toBeUndefined();
  });

  it('a NewFile id is kept', async () => {
    const { store } = await fresh();
    const project = await store.createProject({ name: 'P', origin: 'link', mainFile: 'a.typ', files: [{ path: 'a.typ', text: 'x', id: 'f-1' }], id: 'p-1' });
    expect(project.id).toBe('p-1');
    expect(await store.readFile('p-1', 'a.typ')).toMatchObject({ id: 'f-1' });
  });

  it('the database has the version-1 stores', async () => {
    const { db } = await fresh();
    expect(db.version).toBe(1);
    const shape = Object.fromEntries([...db.objectStoreNames].map(name => {
      const store = db.transaction(name).objectStore(name);
      const indexes = Object.fromEntries([...store.indexNames].map(i => [i, { keyPath: store.index(i).keyPath, unique: store.index(i).unique }]));
      return [name, { keyPath: store.keyPath, indexes }];
    }));
    expect(shape).toEqual({
      projects: { keyPath: 'id', indexes: {} },
      files: { keyPath: 'id', indexes: { byProject: { keyPath: 'projectId', unique: false }, byProjectPath: { keyPath: ['projectId', 'path'], unique: false } } },
      folders: { keyPath: ['projectId', 'path'], indexes: { byProject: { keyPath: 'projectId', unique: false } } },
      sync: { keyPath: 'fileId', indexes: { byProject: { keyPath: 'projectId', unique: false } } },
      history: { keyPath: 'id', indexes: { byFile: { keyPath: 'fileId', unique: false }, byProject: { keyPath: 'projectId', unique: false } } },
      packages: { keyPath: 'spec', indexes: {} },
      fonts: { keyPath: 'id', indexes: { byProject: { keyPath: 'projectId', unique: false } } },
      handles: { keyPath: 'key', indexes: {} },
      kv: { keyPath: 'key', indexes: {} },
    });
  });
});

describe('IndexedDB project store: folders, rename, duplicate and trash', () => {
  it('writeMany is atomic', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ']);
    await expect(store.writeMany(project.id, [{ path: 'a.typ', text: 'a' }, { path: 'b.typ', text: 'b' }, { path: '', text: 'c' }])).rejects.toThrow();
    expect(await pathsOf(store, project.id)).toEqual(['main.typ']);
    const written = await store.writeMany(project.id, [{ path: 'a.typ', text: 'a', id: 'given' }, { path: 'main.typ', text: 'new' }]);
    expect(written.map(f => f.path)).toEqual(['a.typ', 'main.typ']);
    expect(await store.readFile(project.id, 'a.typ')).toMatchObject({ id: 'given', text: 'a' });
    expect(await store.readFile(project.id, 'main.typ')).toMatchObject({ text: 'new' });
  });

  it('renames a folder with its children', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'ch/a.typ', 'ch/b.typ', 'chx.typ']);
    const before = await store.listFiles(project.id);
    await store.renamePath(project.id, 'ch', 'chapters');
    const after = await store.listFiles(project.id);
    expect(after.map(f => f.path).sort()).toEqual(['chapters/a.typ', 'chapters/b.typ', 'chx.typ', 'main.typ']);
    const idOf = (files: typeof after, path: string) => files.find(f => f.path === path)?.id;
    expect(idOf(after, 'chapters/a.typ')).toBe(idOf(before, 'ch/a.typ'));
    expect(idOf(after, 'chapters/b.typ')).toBe(idOf(before, 'ch/b.typ'));
  });

  it('renames by case only', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'Fig.png']);
    const id = (await store.readFile(project.id, 'Fig.png'))?.id;
    await store.renamePath(project.id, 'Fig.png', 'fig.png');
    expect(await pathsOf(store, project.id)).toEqual(['fig.png', 'main.typ']);
    expect((await store.readFile(project.id, 'fig.png'))?.id).toBe(id);
  });

  it('refuses to overwrite', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'a.typ', 'b.typ', 'd/x.typ']);
    await expect(store.renamePath(project.id, 'a.typ', 'b.typ')).rejects.toBeInstanceOf(PathExistsError);
    await expect(store.renamePath(project.id, 'a.typ', 'd')).rejects.toBeInstanceOf(PathExistsError);
    await expect(store.renamePath(project.id, 'd', 'd/inner')).rejects.toThrow();
    expect(await pathsOf(store, project.id)).toEqual(['a.typ', 'b.typ', 'd/x.typ', 'main.typ']);
  });

  it('renaming the main file, or its folder, moves the main file with it', async () => {
    const { store } = await fresh();
    const project = await make(store, ['src/main.typ', 'x.typ']);
    await store.renamePath(project.id, 'src', 'doc');
    expect((await store.getProject(project.id))?.mainFile).toBe('doc/main.typ');
    await store.renamePath(project.id, 'doc/main.typ', 'doc/paper.typ');
    expect((await store.getProject(project.id))?.mainFile).toBe('doc/paper.typ');
  });

  it('trash and restore a file', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'a.typ']);
    const id = (await store.readFile(project.id, 'a.typ'))?.id ?? '';
    await store.trashPath(project.id, 'a.typ');
    expect(await pathsOf(store, project.id)).toEqual(['main.typ']);
    expect((await store.listTrashedFiles(project.id)).map(f => f.id)).toEqual([id]);
    expect(await store.restorePath(project.id, id)).toBe('a.typ');
    expect(await pathsOf(store, project.id)).toEqual(['a.typ', 'main.typ']);
    expect(await store.listTrashedFiles(project.id)).toEqual([]);
  });

  it('trashing a folder trashes its files and drops its folders', async () => {
    const { store } = await fresh();
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }, { path: 'd/a.typ', text: '' }], folders: ['d/empty'] });
    await store.trashPath(project.id, 'd');
    expect(await pathsOf(store, project.id)).toEqual(['main.typ']);
    expect(await store.listFolders(project.id)).toEqual([]);
    expect((await store.listTrashedFiles(project.id)).map(f => f.path)).toEqual(['d/a.typ']);
  });

  it('restore next to a new file of the same name', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'a.typ']);
    const old = (await store.readFile(project.id, 'a.typ'))?.id ?? '';
    await store.trashPath(project.id, 'a.typ');
    await store.writeText(project.id, 'a.typ', 'new');
    expect(await store.restorePath(project.id, old)).toBe('a (2).typ');
    expect(await pathsOf(store, project.id)).toEqual(['a (2).typ', 'a.typ', 'main.typ']);
  });

  it('path checks ignore trashed files', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'a.typ']);
    const old = (await store.readFile(project.id, 'a.typ'))?.id;
    await store.trashPath(project.id, 'a.typ');
    const created = await store.writeText(project.id, 'a.typ', 'again');
    expect(created.id).not.toBe(old);
    await store.renamePath(project.id, 'main.typ', 'b.typ');
    await store.writeText(project.id, 'main.typ', '');
    await store.renamePath(project.id, 'b.typ', 'c.typ');
    expect(await pathsOf(store, project.id)).toEqual(['a.typ', 'c.typ', 'main.typ']);
  });

  it('creates and lists empty folders, and refuses a path in use', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ', 'ch/a.typ']);
    await store.createFolder(project.id, 'figures');
    await store.createFolder(project.id, 'ch/sub');
    expect(await store.listFolders(project.id)).toEqual(['ch/sub', 'figures']);
    await expect(store.createFolder(project.id, 'figures')).rejects.toBeInstanceOf(PathExistsError);
    await expect(store.createFolder(project.id, 'main.typ')).rejects.toBeInstanceOf(PathExistsError);
    await expect(store.createFolder(project.id, 'ch')).rejects.toBeInstanceOf(PathExistsError);
  });

  it('trash, restore and purge a project', async () => {
    const { store } = await fresh();
    const project = await make(store, ['main.typ']);
    await store.trashProject(project.id);
    expect(await store.listProjects()).toEqual([]);
    expect((await store.listTrashedProjects()).map(p => p.id)).toEqual([project.id]);
    await store.restoreProject(project.id);
    expect((await store.listProjects()).map(p => p.id)).toEqual([project.id]);
    await store.purgeProject(project.id);
    expect(await store.getProject(project.id)).toBeUndefined();
    expect(await store.listFiles(project.id)).toEqual([]);
  });

  it('purgeExpired removes old trash', async () => {
    const { store } = await fresh();
    const now = 100 * DAY;
    const project = await make(store, ['main.typ', 'old.typ', 'new.typ']);
    const gone = await make(store, ['main.typ'], 'Gone');
    at(now - 31 * DAY);
    await store.trashPath(project.id, 'old.typ');
    await store.trashProject(gone.id);
    at(now - DAY);
    await store.trashPath(project.id, 'new.typ');
    expect(await store.purgeExpired(now)).toBe(2);
    expect((await store.listTrashedFiles(project.id)).map(f => f.path)).toEqual(['new.typ']);
    expect(await store.getProject(gone.id)).toBeUndefined();
  });

  it('duplicateProject copies with new ids', async () => {
    const { store } = await fresh();
    const project = await store.createProject({ name: 'P', origin: 'import', mainFile: 'main.typ', files: [{ path: 'main.typ', text: 'm' }, { path: 'a.png', blob: new Blob(['x']) }], folders: ['empty'] });
    await store.writeText(project.id, 'gone.typ', '');
    await store.trashPath(project.id, 'gone.typ');
    const copy = await store.duplicateProject(project.id, 'P (copy)');
    expect(copy).toMatchObject({ name: 'P (copy)', mainFile: 'main.typ', origin: 'import', sync: { enabled: false } });
    expect(copy.id).not.toBe(project.id);
    const [a, b] = [await store.listFiles(project.id), await store.listFiles(copy.id)];
    expect(b.map(f => [f.path, f.sha256]).sort()).toEqual(a.map(f => [f.path, f.sha256]).sort());
    expect(b.some(f => a.some(g => g.id === f.id))).toBe(false);
    expect(await store.listFolders(copy.id)).toEqual(['empty']);
  });

  it('QuotaExceededError becomes StorageFullError', async () => {
    const { db } = await fresh();
    const full = new Proxy(db, {
      get(target, key, receiver) {
        if (key === 'transaction') return () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
        const value: unknown = Reflect.get(target, key, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const store = createIdbStore(full);
    await expect(make(store, ['main.typ'])).rejects.toBeInstanceOf(StorageFullError);
    await expect(store.writeText('p', 'a.typ', 'x')).rejects.toBeInstanceOf(StorageFullError);
  });
});
