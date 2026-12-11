import type { ProjectId } from '../core/types';
import type { ProjectStore } from '../storage/project-store';

// Every change to a project's files, from any part of this page (an edit saved, an import, a rename,
// a delete, a restore), told to whoever listens: the sync controller marks the project
// "Changes not synced" and syncs it a few seconds later (M5-T06).
const listeners = new Set<(projectId: ProjectId) => void>();
const inner = new WeakMap<ProjectStore, ProjectStore>();

export function onFilesChanged(cb: (projectId: ProjectId) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function withFileEvents(store: ProjectStore): ProjectStore {
  const after = <T>(projectId: ProjectId, work: Promise<T>): Promise<T> => work.then(result => {
    for (const cb of listeners) cb(projectId);
    return result;
  });
  const wrapped: ProjectStore = {
    ...store,
    writeText: (id, path, text) => after(id, store.writeText(id, path, text)),
    writeBinary: (id, path, blob) => after(id, store.writeBinary(id, path, blob)),
    writeMany: (id, files) => after(id, store.writeMany(id, files)),
    createFolder: (id, path) => after(id, store.createFolder(id, path)),
    renamePath: (id, from, to) => after(id, store.renamePath(id, from, to)),
    trashPath: (id, path) => after(id, store.trashPath(id, path)),
    restorePath: (id, fileId) => after(id, store.restorePath(id, fileId)),
  };
  inner.set(wrapped, store);
  return wrapped;
}

// The store under the events, whose writes tell no one: the sync engine's own pulls aren't changes
// to sync. A save the user makes meanwhile goes through the wrapped store and is still heard.
export function withoutFileEvents(store: ProjectStore): ProjectStore {
  return inner.get(store) ?? store;
}
