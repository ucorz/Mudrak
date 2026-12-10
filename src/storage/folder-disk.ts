import { IGNORED_PREFIX } from '../core/constants';
import { checkPath, isIgnoredPath } from '../core/paths';
import type { ScanInfo } from './folder-scan';

// A live folder on disk (spec §7.5), through the File System Access API. Paths are POSIX and relative
// to the folder; an unsafe path is never handed to the API.

export const isNotFound = (err: unknown): boolean => err instanceof DOMException && (err.name === 'NotFoundError' || err.name === 'TypeMismatchError');
// A file the browser can list but not read (its permissions, a cloud placeholder while offline): left
// out like a missing one, so one such file never stops a whole folder.
export const isUnreadable = (err: unknown): boolean => err instanceof DOMException && err.name === 'NotReadableError';
const isMissing = (err: unknown): boolean => isNotFound(err) || isUnreadable(err);
const notEmpty = (err: unknown): boolean => err instanceof DOMException && err.name === 'InvalidModificationError';
export const infoOf = (file: File): ScanInfo => ({ size: file.size, lastModified: file.lastModified });

const parentOf = (path: string) => {
  const slash = path.lastIndexOf('/');
  return { dir: slash < 0 ? '' : path.slice(0, slash), name: path.slice(slash + 1) };
};

export async function dirAt(root: FileSystemDirectoryHandle, path: string, create = false): Promise<FileSystemDirectoryHandle> {
  let dir = root;
  if (path !== '') for (const name of path.split('/')) dir = await dir.getDirectoryHandle(name, { create });
  return dir;
}

async function fileAt(root: FileSystemDirectoryHandle, path: string, create = false): Promise<FileSystemFileHandle> {
  const { dir, name } = parentOf(path);
  return (await dirAt(root, dir, create)).getFileHandle(name, { create });
}

// The file as it is now, or null when there is no file at that path that can be read.
export async function readDisk(root: FileSystemDirectoryHandle, path: string): Promise<File | null> {
  if (checkPath(path) !== null) return null;
  try {
    return await (await fileAt(root, path)).getFile();
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

// The file's bytes, or null when the browser can't read them.
export async function bytesOn(file: Blob): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

// Anything at that path, a file or a folder, readable or not.
export async function existsOnDisk(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  if (checkPath(path) !== null) return false;
  const { dir, name } = parentOf(path);
  try {
    const parent = await dirAt(root, dir);
    for (const lookUp of [() => parent.getFileHandle(name), () => parent.getDirectoryHandle(name)]) {
      if (await lookUp().then(() => true, (err: unknown) => (isNotFound(err) ? false : Promise.reject(err)))) return true;
    }
    return false;
  } catch (err) {
    if (isNotFound(err)) return false;
    throw err;
  }
}

// Writes the whole file, making its folders, and returns it as the disk has it afterwards.
export async function writeDisk(root: FileSystemDirectoryHandle, path: string, data: string | Blob): Promise<File> {
  const handle = await fileAt(root, path, true);
  const writable = await handle.createWritable();
  try {
    await writable.write(data);
    await writable.close();
  } catch (err) {
    await writable.abort().catch(() => undefined);
    throw err;
  }
  return handle.getFile();
}

export async function removePath(root: FileSystemDirectoryHandle, path: string, recursive: boolean): Promise<void> {
  const { dir, name } = parentOf(path);
  await (await dirAt(root, dir)).removeEntry(name, { recursive });
}

// A directory's entries, read before anything in it changes.
async function entriesOf(dir: FileSystemDirectoryHandle): Promise<[string, FileSystemDirectoryHandle | FileSystemFileHandle][]> {
  const entries: [string, FileSystemDirectoryHandle | FileSystemFileHandle][] = [];
  for await (const entry of dir.entries()) entries.push(entry);
  return entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

// More entries than any project may hold: a walk stops there instead of reading a whole disk.
const WALK_CAP = 20_000;

// Every file's size and time, and every folder, without entering a folder whose files are never shown
// (.git, node_modules, an unsafe name) or opening a file whose name is never shown. Names A–Z, so a
// walk that stops at WALK_CAP always sees the same files. A folder or file that goes, or can't be
// read, while it is walked is left out; only the folder itself failing fails the walk.
export async function walk(root: FileSystemDirectoryHandle): Promise<{ files: Map<string, ScanInfo>; dirs: string[] }> {
  const files = new Map<string, ScanInfo>();
  const dirs: string[] = [];
  const visit = async (dir: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    for (const [name, handle] of await entriesOf(dir)) {
      const path = `${prefix}${name}`;
      if (files.size >= WALK_CAP) return;
      if (isIgnoredPath(path) || checkPath(path) !== null) continue;
      if (handle.kind === 'directory') {
        const before = dirs.length;
        dirs.push(path);
        await visit(handle, `${path}/`).catch((err: unknown) => (isNotFound(err) ? void dirs.splice(before) : Promise.reject(err)));
      } else {
        const file = await handle.getFile().catch((err: unknown) => (isMissing(err) ? null : Promise.reject(err)));
        if (file) files.set(path, infoOf(file));
      }
    }
  };
  await visit(root, '');
  return { files, dirs: dirs.sort() };
}

// After a move or a delete: the folder goes if nothing is left in it. The browser may hold back
// entries a listing doesn't show (links, names it treats as unsafe), and then the folder stays.
async function removeIfEmpty(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  return dir.removeEntry(name).then(() => true, (err: unknown) => (notEmpty(err) || isNotFound(err) ? false : Promise.reject(err)));
}

// A move is a copy, then the old entry goes: every file the browser lists under `from` is copied,
// shown in Mudrak or not. Only once all of them are, each copied file is removed, then each folder
// left empty, deepest first; nothing is removed that wasn't copied. A failed copy removes what it made.
export async function moveOnDisk(root: FileSystemDirectoryHandle, from: string, to: string): Promise<Map<string, File>> {
  const copied = new Map<string, File>();
  const sources: { dir: FileSystemDirectoryHandle; name: string }[] = [];
  const folders: { dir: FileSystemDirectoryHandle; name: string }[] = [];
  const copyTree = async (dir: FileSystemDirectoryHandle, target: string): Promise<void> => {
    await dirAt(root, target, true);
    for (const [name, handle] of await entriesOf(dir)) {
      if (handle.kind === 'directory') {
        await copyTree(handle, `${target}/${name}`);
        folders.push({ dir, name });
      } else {
        copied.set(`${target}/${name}`, await writeDisk(root, `${target}/${name}`, await handle.getFile()));
        sources.push({ dir, name });
      }
    }
  };
  const { dir: parent, name } = parentOf(from);
  const fromParent = await dirAt(root, parent);
  try {
    const file = await readDisk(root, from);
    if (file) {
      copied.set(to, await writeDisk(root, to, file));
      sources.push({ dir: fromParent, name });
    } else {
      await copyTree(await dirAt(root, from), to);
      folders.push({ dir: fromParent, name });
    }
  } catch (err) {
    await removePath(root, to, true).catch(() => undefined);
    throw err;
  }
  for (const source of sources) await source.dir.removeEntry(source.name);
  for (const folder of folders) await removeIfEmpty(folder.dir, folder.name);
  return copied;
}

// Files the operating system leaves in folders, which no one misses. An AppleDouble file (`._name`)
// goes only when the file it belongs to isn't there.
const LITTER = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];

// After a folder's files went to Trash: its litter goes, then every folder left empty, deepest first.
// Anything else stays, so nothing Mudrak doesn't show is ever deleted.
export async function pruneFolder(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const emptied = async (dir: FileSystemDirectoryHandle): Promise<boolean> => {
    let empty = true;
    const entries = await entriesOf(dir);
    const names = new Set(entries.map(([name]) => name));
    for (const [name, handle] of entries) {
      const litter = LITTER.includes(name) || (name.startsWith(IGNORED_PREFIX) && !names.has(name.slice(IGNORED_PREFIX.length)));
      const gone = handle.kind === 'directory' ? (await emptied(handle)) && (await removeIfEmpty(dir, name)) : litter && (await dir.removeEntry(name).then(() => true));
      if (!gone) empty = false;
    }
    return empty;
  };
  const { dir: parent, name } = parentOf(path);
  const dir = await dirAt(root, path).catch((err: unknown) => (isNotFound(err) ? null : Promise.reject(err)));
  if (dir && (await emptied(dir))) await removeIfEmpty(await dirAt(root, parent), name);
}
