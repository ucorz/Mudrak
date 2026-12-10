import type { IDBPDatabase } from 'idb';
import { ENGINE } from '../core/constants';
import { sha256Hex } from '../core/hash';
import type { FileEntry, Project, ProjectId } from '../core/types';
import type { MudrakSchema } from './db';

// The records of a live-folder project (spec §7.5, §15) that aren't its files: the project with its
// folder's handle, a version kept in Trash, and the handles and scan info of projects that are gone.

type Db = IDBPDatabase<MudrakSchema>;
export const folderHandleKey = (projectId: ProjectId): string => `folder:${projectId}`;
export const folderScanKey = (projectId: ProjectId): string => `folderScan:${projectId}`;

// A new project on a folder the user picked; the first scan fills in its files.
export async function addFolderProject(db: Db, input: { name: string; handle: FileSystemDirectoryHandle }): Promise<Project> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const key = folderHandleKey(id);
  const project: Project = {
    id, name: input.name, mainFile: '', storage: 'folder', folderHandleKey: key, createdAt: now, updatedAt: now,
    origin: 'folder', sync: { enabled: false }, typstVersion: ENGINE.typstVersion,
  };
  const tx = db.transaction(['projects', 'handles'], 'readwrite');
  await Promise.all([tx.objectStore('projects').add(project), tx.objectStore('handles').put({ key, handle: input.handle }), tx.done]);
  return project;
}

// A version that is nowhere on disk, kept in Trash so it can be restored (a conflict's "Keep disk
// version" when the disk file is gone).
export async function keepInTrash(db: Db, projectId: ProjectId, path: string, content: { text?: string; blob?: Blob }): Promise<FileEntry> {
  const bytes = content.text !== undefined ? new TextEncoder().encode(content.text) : new Uint8Array(await (content.blob ?? new Blob([])).arrayBuffer());
  const now = Date.now();
  const entry: FileEntry = {
    id: crypto.randomUUID(), projectId, path, kind: content.text !== undefined ? 'text' : 'binary', size: bytes.byteLength, sha256: await sha256Hex(bytes),
    ...(content.text !== undefined ? { text: content.text } : { blob: new Blob([bytes]) }), updatedAt: now, trashedAt: now,
  };
  await db.put('files', entry);
  return entry;
}

// The handles and scan records of projects that are gone (purged, or emptied from Trash). The
// projects are read in the same transaction, so a folder another tab opens meanwhile keeps its handle.
export async function forgetRemovedFolders(db: Db): Promise<void> {
  const tx = db.transaction(['projects', 'handles', 'kv'], 'readwrite');
  const ids = new Set(await tx.objectStore('projects').getAllKeys());
  const orphan = (prefix: string) => (key: string) => key.startsWith(prefix) && !ids.has(key.slice(prefix.length));
  const handles = (await tx.objectStore('handles').getAllKeys()).filter(orphan(folderHandleKey('')));
  const scans = (await tx.objectStore('kv').getAllKeys()).filter(orphan(folderScanKey('')));
  await Promise.all([...handles.map(key => tx.objectStore('handles').delete(key)), ...scans.map(key => tx.objectStore('kv').delete(key)), tx.done]);
}
