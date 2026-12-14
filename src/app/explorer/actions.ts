import { MSG } from '../../core/messages';
import { basename, dirname, joinPath } from '../../core/paths';
import type { ProjectId } from '../../core/types';
import { isStorageFull, PathExistsError } from '../../storage/errors';
import type { ProjectStore } from '../../storage/project-store';
import { createUntitled } from '../project-loader';
import type { Session } from '../session';
import { copyName, isValidName } from './names';

// File, folder and project actions (spec §7.1, M2-T07). Each one saves the open file first, changes
// the store, then lets the session bring the engine, the editor and the tree up to date. A failure
// is reported in the dock; a name problem leaves the name field open (the action returns false).

export interface FileActions {
  newFile(folder: string, name: string): Promise<boolean>;
  newFolder(folder: string, name: string): Promise<boolean>;
  rename(path: string, name: string): Promise<boolean>;
  remove(path: string): Promise<void>;
  duplicate(path: string): Promise<void>;
  setMain(path: string): Promise<void>;
  download(path: string): Promise<void>;
  move(path: string, folder: string): Promise<void>;
  renameProject(name: string): Promise<boolean>;
  duplicateProject(): Promise<void>;
  deleteProject(): Promise<void>;
}

const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

export function createFileActions(deps: {
  store: ProjectStore; projectId: ProjectId; session: Session;
  flush(): Promise<void>; open(path: string, line?: number): void; switchTo(id: ProjectId): Promise<void>;
  notify(text: string, action?: { label: string; run(): void }): void;
  download(blob: Blob, name: string): void;
}): FileActions {
  const { store, projectId: id, session, notify } = deps;
  const failed = (err: unknown) => notify(err instanceof PathExistsError ? MSG.nameTaken : isStorageFull(err) ? MSG.storageFull : err instanceof Error ? err.message : MSG.storageBlocked);
  // Runs one action; on failure says why and returns `otherwise`.
  async function act<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
    try {
      await deps.flush();
      return await work();
    } catch (err) {
      failed(err);
      return otherwise;
    }
  }
  const taken = async (path: string) => {
    const [files, folders] = await Promise.all([store.listFiles(id), store.listFolders(id)]);
    return files.some(f => under(f.path, path)) || folders.some(f => under(f, path));
  };
  const valid = (name: string) => {
    if (!isValidName(name)) notify(MSG.nameInvalid);
    return isValidName(name);
  };

  return {
    newFile: (folder, name) => act(async () => {
      if (!valid(name)) return false;
      const path = joinPath(folder, name);
      if (await taken(path)) throw new PathExistsError(path);
      await store.writeText(id, path, '');
      await session.resync();
      // At line 1, so the editor takes focus for typing, on a phone too, where a file opened only to
      // read focuses its tab (review of the UX pass).
      deps.open(path, 1);
      return true;
    }, false),

    newFolder: (folder, name) => act(async () => {
      if (!valid(name)) return false;
      await store.createFolder(id, joinPath(folder, name));
      await session.resync();
      return true;
    }, false),

    rename: (path, name) => act(async () => {
      if (!valid(name)) return false;
      const to = joinPath(dirname(path), name);
      if (to !== path) {
        await store.renamePath(id, path, to);
        await session.resync({ from: path, to });
      }
      return true;
    }, false),

    move: (path, folder) => act(async () => {
      const to = joinPath(folder, basename(path));
      if (to === path || under(folder, path)) return;
      await store.renamePath(id, path, to);
      await session.resync({ from: path, to });
    }, undefined),

    // Undo restores the files by id and the empty folders that went with them.
    remove: path => act(async () => {
      const [files, folders] = await Promise.all([store.listFiles(id), store.listFolders(id)]);
      const ids = files.filter(f => under(f.path, path)).map(f => f.id);
      const emptyFolders = folders.filter(f => under(f, path));
      await store.trashPath(id, path);
      const { mainMissing } = await session.resync();
      const undo = () => void act(async () => {
        for (const fileId of ids) await store.restorePath(id, fileId);
        for (const folder of emptyFolders) await store.createFolder(id, folder).catch(() => undefined);
        await session.resync();
        notify('');
      }, undefined);
      notify(mainMissing ? MSG.mainFileDeleted : MSG.movedToTrash(basename(path)), { label: 'Undo', run: undo });
    }, undefined),

    duplicate: path => act(async () => {
      const files = await store.listFiles(id);
      const existing = new Set([...files.map(f => f.path), ...(await store.listFolders(id))]);
      const target = copyName(path, existing);
      const copies = files.filter(f => under(f.path, path)).map(f => ({ path: `${target}${f.path.slice(path.length)}`, text: f.text, blob: f.blob }));
      await store.writeMany(id, copies);
      await session.resync();
    }, undefined),

    setMain: path => act(async () => {
      await store.updateProject(id, { mainFile: path });
      await session.resync();
    }, undefined),

    download: path => act(async () => {
      const file = await store.readFile(id, path);
      if (!file) return;
      // A user file goes out as application/octet-stream (spec §12.2 item 3).
      const content = file.text !== undefined ? new Blob([file.text]) : (file.blob ?? new Blob([]));
      deps.download(new Blob([content], { type: 'application/octet-stream' }), basename(path));
    }, undefined),

    renameProject: name => act(async () => {
      const trimmed = name.trim();
      if (trimmed === '') {
        notify(MSG.nameInvalid);
        return false;
      }
      await store.updateProject(id, { name: trimmed });
      return true;
    }, false),

    // The copy, "Name copy" (then "Name copy 2", …), opens.
    duplicateProject: () => act(async () => {
      const [project, all] = await Promise.all([store.getProject(id), store.listProjects()]);
      if (!project) return;
      const names = new Set(all.map(p => p.name));
      let name = `${project.name} copy`;
      for (let n = 2; names.has(name); n++) name = `${project.name} copy ${n}`;
      await deps.switchTo((await store.duplicateProject(id, name)).id);
    }, undefined),

    // The project goes to Trash; the most recent other project opens, or a new "Untitled".
    deleteProject: () => act(async () => {
      await store.trashProject(id);
      const next = (await store.listProjects())[0] ?? (await createUntitled(store));
      await deps.switchTo(next.id);
    }, undefined),
  };
}
