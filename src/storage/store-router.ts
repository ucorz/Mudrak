import type { ProjectId } from '../core/types';
import { NotFoundError } from './errors';
import type { FileMethods } from './folder-store';
import type { ProjectStore } from './project-store';

// A live-folder project (spec §7.5) keeps its files on disk: its file methods go to the folder's
// methods, everything else, and every call for another project, to IndexedDB, so the rest of the app
// doesn't change. `folderFor` answers at once, from the folder projects the page knows.
export function createStoreRouter(idb: ProjectStore, folderFor: (projectId: ProjectId) => FileMethods | null): ProjectStore {
  const files = (id: ProjectId): FileMethods => folderFor(id) ?? idb;
  return {
    ...idb,
    listFiles: id => files(id).listFiles(id),
    readFile: (id, path) => files(id).readFile(id, path),
    writeText: (id, path, text) => files(id).writeText(id, path, text),
    writeBinary: (id, path, blob) => files(id).writeBinary(id, path, blob),
    writeMany: (id, list) => files(id).writeMany(id, list),
    createFolder: (id, path) => files(id).createFolder(id, path),
    listFolders: id => files(id).listFolders(id),
    renamePath: (id, from, to) => files(id).renamePath(id, from, to),
    trashPath: (id, path) => files(id).trashPath(id, path),
    restorePath: (id, fileId) => files(id).restorePath(id, fileId),
    listTrashedFiles: id => files(id).listTrashedFiles(id),
    // Copying the project's records would give a second project on the same folder. The copy is a
    // browser project instead, with the files as they are on disk now.
    async duplicateProject(id, name) {
      const folder = folderFor(id);
      if (!folder) return idb.duplicateProject(id, name);
      const project = await idb.getProject(id);
      if (!project) throw new NotFoundError(`No project ${id}.`);
      const [list, folders] = await Promise.all([folder.listFiles(id), folder.listFolders(id)]);
      return idb.createProject({
        name, origin: 'import', mainFile: project.mainFile, folders,
        files: list.map(f => (f.text !== undefined ? { path: f.path, text: f.text } : { path: f.path, blob: f.blob ?? new Blob([]) })),
      });
    },
  };
}
