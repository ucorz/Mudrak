import { describe, expect, it } from 'vitest';
import type { FileEntry, Project } from '../core/types';
import type { ProjectStore } from './project-store';
import { createStoreRouter } from './store-router';

// Two stores that record every call, so each test can see which one the router chose.
type Call = { to: string; method: string; args: unknown[] };
const METHODS = [
  'listProjects', 'getProject', 'createProject', 'updateProject', 'listFiles', 'readFile', 'writeText', 'writeBinary', 'writeMany',
  'duplicateProject', 'trashProject', 'restoreProject', 'purgeProject', 'listTrashedProjects', 'createFolder', 'listFolders',
  'renamePath', 'trashPath', 'restorePath', 'listTrashedFiles', 'purgeExpired',
] as const satisfies readonly (keyof ProjectStore)[];
const FILE_METHODS = ['listFiles', 'readFile', 'writeText', 'writeBinary', 'writeMany', 'createFolder', 'listFolders', 'renamePath', 'trashPath', 'restorePath', 'listTrashedFiles'] as const;

function recording(to: string, calls: Call[], answers: Partial<Record<(typeof METHODS)[number], unknown>> = {}): ProjectStore {
  return Object.fromEntries(METHODS.map(method => [method, async (...args: unknown[]) => {
    calls.push({ to, method, args });
    return answers[method];
  }])) as unknown as ProjectStore;
}
const routed = (answers: { idb?: Parameters<typeof recording>[2]; folder?: Parameters<typeof recording>[2] } = {}) => {
  const calls: Call[] = [];
  const folder = recording('folder', calls, answers.folder);
  return { calls, router: createStoreRouter(recording('idb', calls, answers.idb), id => (id === 'F' ? folder : null)) };
};
const names = (calls: Call[]) => calls.map(c => `${c.to}.${c.method}`);
const call = (store: ProjectStore, method: (typeof METHODS)[number], ...args: unknown[]) => (store[method] as (...a: unknown[]) => Promise<unknown>)(...args);

describe('createStoreRouter', () => {
  it('sends writeText, listFiles and renamePath for a folder project to the folder', async () => {
    const { calls, router } = routed();
    await router.writeText('F', 'main.typ', '= A');
    await router.listFiles('F');
    await router.renamePath('F', 'a.typ', 'b.typ');
    expect(calls).toEqual([
      { to: 'folder', method: 'writeText', args: ['F', 'main.typ', '= A'] },
      { to: 'folder', method: 'listFiles', args: ['F'] },
      { to: 'folder', method: 'renamePath', args: ['F', 'a.typ', 'b.typ'] },
    ]);
  });

  it('sends every file method for a folder project to the folder, and for another project to IndexedDB', async () => {
    const { calls, router } = routed();
    for (const method of FILE_METHODS) await call(router, method, 'F');
    for (const method of FILE_METHODS) await call(router, method, 'I');
    expect(names(calls)).toEqual([...FILE_METHODS.map(m => `folder.${m}`), ...FILE_METHODS.map(m => `idb.${m}`)]);
  });

  it('sends project methods to IndexedDB, even for a folder project', async () => {
    const { calls, router } = routed();
    await router.listProjects();
    await router.createProject({ name: 'New', origin: 'new', mainFile: 'main.typ', files: [] });
    await router.updateProject('F', { name: 'Renamed' });
    for (const method of ['getProject', 'trashProject', 'restoreProject', 'purgeProject', 'listTrashedProjects', 'purgeExpired'] as const) await call(router, method, 'F');
    expect(names(calls)).toEqual([
      'idb.listProjects', 'idb.createProject', 'idb.updateProject',
      'idb.getProject', 'idb.trashProject', 'idb.restoreProject', 'idb.purgeProject', 'idb.listTrashedProjects', 'idb.purgeExpired',
    ]);
    expect(calls[2].args).toEqual(['F', { name: 'Renamed' }]);
  });

  it('duplicates a folder project into a browser project with the folder\'s files', async () => {
    const blob = new Blob(['png']);
    const files: FileEntry[] = [
      { id: '1', projectId: 'F', path: 'main.typ', kind: 'text', size: 3, sha256: 'a', text: '= A', updatedAt: 1 },
      { id: '2', projectId: 'F', path: 'img/a.png', kind: 'binary', size: 3, sha256: 'b', blob, updatedAt: 1 },
    ];
    const project: Project = {
      id: 'F', name: 'Thesis', mainFile: 'main.typ', storage: 'folder', folderHandleKey: 'folder:F', createdAt: 1, updatedAt: 1,
      origin: 'folder', sync: { enabled: false }, typstVersion: '0.15.1',
    };
    const copy = { ...project, id: 'C', storage: 'idb', origin: 'import' };
    const { calls, router } = routed({ idb: { getProject: project, createProject: copy }, folder: { listFiles: files, listFolders: ['empty', 'img'] } });
    expect(await router.duplicateProject('F', 'Thesis copy')).toEqual(copy);
    expect(names(calls)).not.toContain('idb.duplicateProject');
    expect(calls.find(c => c.method === 'createProject')?.args).toEqual([{
      name: 'Thesis copy', origin: 'import', mainFile: 'main.typ', folders: ['empty', 'img'],
      files: [{ path: 'main.typ', text: '= A' }, { path: 'img/a.png', blob }],
    }]);
  });

  it('duplicates any other project in IndexedDB', async () => {
    const { calls, router } = routed();
    await router.duplicateProject('I', 'Copy');
    expect(calls).toEqual([{ to: 'idb', method: 'duplicateProject', args: ['I', 'Copy'] }]);
  });
});
