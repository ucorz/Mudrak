import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS } from '../core/constants';
import { MSG } from '../core/messages';
import type { FileEntry, ProjectId } from '../core/types';
import type { MudrakSchema } from '../storage/db';
import type { FileMethods } from '../storage/folder-store';
import { isStorageFull } from '../storage/errors';
import type { ProjectStore } from '../storage/project-store';
import type { FolderGuard, FolderSession } from './folder-watch';
import { setSetting } from './settings';
import { exposeTestHook } from './test-hook';

// Live local folders (spec §7.5; Chromium, where `showDirectoryPicker` exists): which projects are
// folders, their file methods for the store router, opening a folder, and the banner when one can't
// be opened. The folder store, the guard and the conflict dialog load when a folder is first used.

export interface FolderProjects {
  folderFor(projectId: ProjectId): FileMethods | null;
  canOpen: boolean;
  open(switchTo: (id: ProjectId) => Promise<void>): void;   // from a click: the picker needs the gesture
  watch(open: FolderSession): void;                         // the open project, once the page has booted
}
// Why a folder project's files can't be read: its folder is gone, the browser needs the user's
// permission again, or the code that reads folders didn't load (offline before it was cached).
type Blocked = { kind: 'gone' } | { kind: 'failed' } | { kind: 'permission'; handle: FileSystemDirectoryHandle };
type State = Blocked | { kind: 'open'; guard: FolderGuard };
const blockedText = (state: Blocked) => (state.kind === 'gone' ? MSG.folderGone : state.kind === 'failed' ? MSG.openFailed : MSG.folderPermission);

export async function mountFolderProjects(deps: {
  db: IDBPDatabase<MudrakSchema>; idb: ProjectStore; root: HTMLElement | null; notify(text: string): void; changed(): void;
}): Promise<FolderProjects> {
  const { db, idb } = deps;
  const folderIds = new Set((await db.getAll('projects')).filter(p => p.storage === 'folder').map(p => p.id));
  if (folderIds.size > 0 || (await db.count('handles')) > 0) void import('../storage/folder-records').then(m => m.forgetRemovedFolders(db)).catch(() => undefined);
  let session: FolderSession | null = null;
  let banner: HTMLElement | null = null;

  // The folder can't be read: it's gone, or the browser needs the user's permission again, which it
  // asks for only from a click. Once granted, the project opens again from the start.
  function showBlocked(projectId: ProjectId, state: Blocked): void {
    if (!deps.root || banner) return;
    banner = document.createElement('div');
    banner.className = 'banner banner-with-action';
    banner.dataset.testid = 'banner-folder';
    banner.setAttribute('role', 'alert');
    const text = document.createElement('span');
    text.textContent = blockedText(state);
    banner.append(text);
    if (state.kind === 'permission') {
      const allow = document.createElement('button');
      allow.type = 'button';
      allow.className = 'btn-secondary';
      allow.textContent = 'Allow';
      allow.addEventListener('click', () => void state.handle.requestPermission({ mode: 'readwrite' }).then(answer => {
        if (answer === 'granted') void session?.switchTo(projectId);
      }, () => undefined));
      banner.append(allow);
    }
    deps.root.prepend(banner);
  }

  // A folder that can't be read is a state the page shows, not a failed start.
  async function openState(projectId: ProjectId): Promise<State> {
    const project = await db.get('projects', projectId);
    const record = project?.folderHandleKey ? await db.get('handles', project.folderHandleKey) : undefined;
    if (!record) return { kind: 'gone' };
    const { handle } = record;
    if ((await handle.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt')) !== 'granted') return { kind: 'permission', handle };
    const missing = await handle.keys().next().then(() => null, (err: unknown) => (err instanceof DOMException && err.name === 'NotAllowedError' ? 'permission' : 'gone'));
    if (missing) return missing === 'gone' ? { kind: 'gone' } : { kind: 'permission', handle };
    const code = await Promise.all([import('../storage/folder-store'), import('./folder-watch')]).catch(() => null);
    if (!code) return { kind: 'failed' };
    const [{ createFolderStore }, { guardFolder }] = code;
    const guard = guardFolder(createFolderStore(projectId, handle, db), {
      db, projectId, lost: kind => showBlocked(projectId, kind === 'gone' ? { kind } : { kind, handle }), notify: deps.notify,
    });
    return { kind: 'open', guard };
  }
  const states = new Map<ProjectId, Promise<State>>();
  const stateOf = (projectId: ProjectId): Promise<State> => {
    const state = states.get(projectId) ?? openState(projectId);
    states.set(projectId, state);
    return state;
  };

  // Until its folder can be read, a folder project shows no files and refuses every change; its Trash
  // is in IndexedDB, so it still lists.
  function methodsFor(projectId: ProjectId): FileMethods {
    const read = async <T>(work: (m: FileMethods) => Promise<T>, blocked: () => T | Promise<T>): Promise<T> => {
      const state = await stateOf(projectId);
      return state.kind === 'open' ? work(state.guard.methods) : blocked();
    };
    const change = <T>(work: (m: FileMethods) => Promise<T>): Promise<T> => read(work, async () => {
      const state = await stateOf(projectId);
      throw new Error(state.kind === 'open' ? MSG.openFailed : blockedText(state));
    });
    return {
      listFiles: id => read(m => m.listFiles(id), (): FileEntry[] => []),
      readFile: (id, path) => read(m => m.readFile(id, path), () => undefined),
      listFolders: id => read(m => m.listFolders(id), (): string[] => []),
      listTrashedFiles: id => read(m => m.listTrashedFiles(id), () => idb.listTrashedFiles(id)),
      writeText: (id, path, text) => change(m => m.writeText(id, path, text)),
      writeBinary: (id, path, blob) => change(m => m.writeBinary(id, path, blob)),
      writeMany: (id, files) => change(m => m.writeMany(id, files)),
      createFolder: (id, path) => change(m => m.createFolder(id, path)),
      renamePath: (id, from, to) => change(m => m.renamePath(id, from, to)),
      trashPath: (id, path) => change(m => m.trashPath(id, path)),
      restorePath: (id, fileId) => change(m => m.restorePath(id, fileId)),
    };
  }
  const methods = new Map<ProjectId, FileMethods>();

  // A new project on the folder, named after it, with the main file an import would choose; nothing is
  // written to the folder. The same folder again opens its project, out of Trash if need be.
  async function create(handle: FileSystemDirectoryHandle): Promise<ProjectId> {
    for (const p of await db.getAll('projects')) {
      const record = p.storage === 'folder' && p.folderHandleKey ? await db.get('handles', p.folderHandleKey) : undefined;
      if (!record || !(await record.handle.isSameEntry(handle).catch(() => false))) continue;
      if (p.trashedAt !== undefined) {
        await idb.restoreProject(p.id);
        deps.changed();
      }
      return p.id;
    }
    const [{ addFolderProject }, { createFolderStore }, { detectMainFile }] = await Promise.all([import('../storage/folder-records'), import('../storage/folder-store'), import('../import/main-file')]);
    const project = await addFolderProject(db, { name: handle.name, handle });
    folderIds.add(project.id);
    try {
      const store = createFolderStore(project.id, handle, db);
      const { added } = await store.scan();
      const toml = added.includes('typst.toml') ? (await store.readFile(project.id, 'typst.toml'))?.text : undefined;
      const main = detectMainFile(added, toml);
      if (main) await idb.updateProject(project.id, { mainFile: main });
    } catch (err) {
      folderIds.delete(project.id);
      await idb.purgeProject(project.id).catch(() => undefined);
      throw err;
    }
    deps.changed();
    return project.id;
  }
  // e2e only (index §5): Playwright can't drive the picker, so a test opens any folder handle, such as
  // one in the origin private file system, and reloads into it.
  exposeTestHook({
    openFolderForTest: async (handle: FileSystemDirectoryHandle) => {
      const id = await create(handle);
      setSetting(SETTINGS_KEYS.currentProject, id);
      return id;
    },
  });

  return {
    folderFor(projectId) {
      if (!folderIds.has(projectId)) return null;
      const found = methods.get(projectId) ?? methodsFor(projectId);
      methods.set(projectId, found);
      return found;
    },
    canOpen: typeof window !== 'undefined' && 'showDirectoryPicker' in window,
    open(switchTo) {
      const picking = window.showDirectoryPicker({ mode: 'readwrite' });
      void picking.then(create).then(switchTo, (err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // In Mudrak's words, not the browser's or the database's (M4 review). Telling a folder that went
        // missing apart would need the disk code, which loads only with a folder project.
        deps.notify(isStorageFull(err) ? MSG.storageFull : MSG.folderOpenFailed);
      });
    },
    // Only the tab that edits the project scans the folder and writes to it.
    watch(open) {
      const projectId = open.projectId;
      if (!projectId || !folderIds.has(projectId)) return;
      session = open;
      void stateOf(projectId).then(state => {
        if (state.kind !== 'open') {
          showBlocked(projectId, state);
          open.readOnly?.();
        } else if (open.editing) {
          state.guard.attach(open);
          state.guard.listen();
        }
      }, () => undefined);
    },
  };
}
