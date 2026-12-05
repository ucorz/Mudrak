import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENGINE } from '../core/constants';
import { sha256Hex } from '../core/hash';
import { openMudrakDb } from './db';
import { createIdbStore } from './idb-store';

let n = 0;
const fresh = async () => {
  n += 1;
  const db = await openMudrakDb(`mudrak-test-${n}-${Math.random()}`);
  return { db, store: createIdbStore(db) };
};
const at = (ms: number) => vi.spyOn(Date, 'now').mockReturnValue(ms);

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
