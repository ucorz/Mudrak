import type { IDBPDatabase } from 'idb';
import { MSG } from '../core/messages';
import { type MudrakSchema, openMudrakDbOrFallback } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import type { ProjectStore } from '../storage/project-store';
import { createStoreRouter } from '../storage/store-router';
import { requestPersistence } from '../storage/usage';
import { type FolderProjects, mountFolderProjects } from './folder-projects';
import { lazyOpen } from './lazy';
import { withFileEvents } from './file-events';
import { withProjectEvents } from './read-only';

// Storage notices (spec §8.4). When IndexedDB is blocked the page works from memory and says so,
// with a way to the Storage dialog; persistence is asked for once the user has work worth keeping.

export function showStorageBanner(root: HTMLElement, openStorage: () => void): void {
  const banner = document.createElement('div');
  banner.className = 'banner banner-with-action';
  banner.dataset.testid = 'banner-storage';
  banner.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = MSG.storageBlocked;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-secondary';
  button.textContent = 'Storage…';
  button.addEventListener('click', openStorage);
  banner.append(text, button);
  root.prepend(banner);
}

// Asks the browser to keep the projects (navigator.storage.persist()) at most once per page.
// Firefox shows a prompt, so it waits for the user's own work: a project they create or import,
// or their first saved edit.
export function persistenceAsker(enabled: boolean): () => void {
  let asked = !enabled;
  return () => {
    if (asked) return;
    asked = true;
    void requestPersistence().catch(() => false);
  };
}

// The page's storage (spec §8.4): IndexedDB, or the same schema in memory with the banner when the
// browser blocks it; the store, which tells other tabs about project changes and, once the page has
// booted, asks for persistence after a project is created; and the Storage dialog, built when first
// opened. A live-folder project's files go to its folder (M4-T09) through the store router. Moved
// out of main.ts to keep it short.
export async function openProjectStorage(opts: { root: HTMLElement | null; notify(text: string): void; projectsChanged(): void }): Promise<{
  opened: { db: IDBPDatabase<MudrakSchema>; persistent: boolean } | null; store: ProjectStore | null; folders: FolderProjects | null;
  askPersistence(): void; openStorage: (() => void) | undefined; setCanWrite(on: boolean): void; booted(): void;
}> {
  const opened = await openMudrakDbOrFallback().catch(() => null);
  let isBooted = false;
  let canWrite = false;   // this tab edits the project; a read-only tab can't empty Trash
  const askPersistence = persistenceAsker(opened?.persistent === true);
  const changed = () => {
    opts.projectsChanged();
    if (isBooted) askPersistence();
  };
  const idb = opened ? createIdbStore(opened.db) : null;
  const folders = opened && idb ? await mountFolderProjects({ db: opened.db, idb, root: opts.root, notify: opts.notify, changed }).catch(() => null) : null;
  const store = idb ? withFileEvents(withProjectEvents(folders ? createStoreRouter(idb, folders.folderFor) : idb, changed)) : null;
  // The dialog loads when first opened (spec §13).
  const openStorage = opened && store
    ? lazyOpen(() => import('./dialogs/storage').then(m => m.mountStorageDialog({ db: opened.db, store, inMemory: !opened.persistent, notify: opts.notify, canEmptyTrash: () => canWrite })), () => opts.notify(MSG.openFailed))
    : undefined;
  if (opened && !opened.persistent && opts.root && openStorage) showStorageBanner(opts.root, openStorage);
  return { opened, store, folders, askPersistence, openStorage, setCanWrite: on => { canWrite = on; }, booted: () => { isBooted = true; } };
}
