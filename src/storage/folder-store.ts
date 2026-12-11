import type { IDBPDatabase, IDBPTransaction } from 'idb';
import { sha256Hex } from '../core/hash';
import { checkPath, numberedPath } from '../core/paths';
import type { FileEntry, Project, ProjectId } from '../core/types';
import { classifyFile } from '../import/classify';
import { fromStored } from './blobs';
import type { MudrakSchema, StoredFileEntry } from './db';
import { NotFoundError, PathExistsError } from './errors';
import { bytesOn, dirAt, existsOnDisk, infoOf, isNotFound, moveOnDisk, pruneFolder, readDisk, removePath, walk, writeDisk } from './folder-disk';
import { folderScanKey } from './folder-records';
import { diffScan, keepScanned, type ScanInfo } from './folder-scan';
import type { ProjectStore } from './project-store';

// A live-folder project (spec §7.5, §15): the disk holds the content. IndexedDB holds the metadata,
// FileEntry records without text or blob, so file ids survive renames; trashed copies, with their
// content; and the size and time of each file as last seen, under the kv key folderScan:<id>.

// The file methods of a project store: what a live folder answers for itself.
export type FileMethods = Pick<ProjectStore, 'listFiles' | 'readFile' | 'writeText' | 'writeBinary' | 'writeMany' | 'createFolder' | 'listFolders' | 'renamePath' | 'trashPath' | 'restorePath' | 'listTrashedFiles'>;

export interface FolderStore extends FileMethods {
  scan(): Promise<{ added: string[]; removed: string[]; changed: string[] }>;   // updates the metadata
  isChangedOnDisk(path: string): Promise<boolean>;
}

type Db = IDBPDatabase<MudrakSchema>;
type Tx = IDBPTransaction<MudrakSchema, ('projects' | 'files' | 'folders' | 'kv')[], 'readwrite'>;
type Content = { kind: FileEntry['kind']; size: number; sha256: string; text?: string };

const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const moved = (path: string, from: string, to: string) => `${to}${path.slice(from.length)}`;
function assertSafe(path: string): void {
  if (checkPath(path) !== null) throw new Error(`Unsafe path: ${JSON.stringify(path)}`);
}
// Text when it is UTF-8 and small enough to edit (classifyFile), as an import decides. A byte-order
// mark stays in the text, so the text gives back the bytes its hash is of (backups and sync check it,
// M5 review) and a save doesn't drop the mark from the file on disk.
async function contentOf(path: string, bytes: Uint8Array): Promise<Content> {
  const kind = classifyFile(path, bytes);
  const base = { kind, size: bytes.byteLength, sha256: await sha256Hex(bytes) };
  return kind === 'text' ? { ...base, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) } : base;
}
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

export function createFolderStore(projectId: ProjectId, root: FileSystemDirectoryHandle, db: Db): FolderStore {
  let known: Map<string, ScanInfo> | null = null;
  // Texts already read, kept while the file's size and time stay the same.
  const texts = new Map<string, { at: ScanInfo; text: string; sha256: string }>();
  const loadKnown = async () => (known ??= new Map(Object.entries(((await db.get('kv', folderScanKey(projectId)))?.value ?? {}) as Record<string, ScanInfo>)));
  const own = (id: ProjectId) => {
    if (id !== projectId) throw new NotFoundError(`No project ${id} in this folder.`);
  };
  const records = async () => db.getAllFromIndex('files', 'byProject', projectId);
  const live = async () => (await records()).filter(r => r.trashedAt === undefined);
  const folderPaths = async () => (await db.getAllFromIndex('folders', 'byProject', projectId)).map(f => f.path).sort();

  // One transaction for the metadata, the scan info and, when something changed (`patch`), the
  // project's time. A write has changed the disk already, so it updates the scan info at once; a
  // scan's new info (`replace`) counts only once it is stored, so a failed scan leaves every change
  // it saw still to be found.
  async function change(work: (tx: Tx, known: Map<string, ScanInfo>) => Promise<unknown>[], patch: Partial<Project> | null = {}, replace?: Map<string, ScanInfo>): Promise<void> {
    const k = replace ?? (await loadKnown());
    const tx = db.transaction(['projects', 'files', 'folders', 'kv'], 'readwrite');
    const touch = async () => {
      const project = await tx.objectStore('projects').get(projectId);
      if (project && patch) await tx.objectStore('projects').put({ ...project, ...patch, updatedAt: Date.now() });
    };
    const writes = work(tx, k);
    await Promise.all([...writes, touch(), tx.objectStore('kv').put({ key: folderScanKey(projectId), value: Object.fromEntries(k) }), tx.done]);
    if (replace) known = replace;
  }

  // The record with its content as the disk has it now; null when the file is gone or can't be read.
  async function withContent(record: StoredFileEntry): Promise<FileEntry | null> {
    const file = await readDisk(root, record.path);
    if (!file) return null;
    const at = infoOf(file);
    const was = (await loadKnown()).get(record.path);
    const unchanged = was?.size === at.size && was.lastModified === at.lastModified;
    const meta = { id: record.id, projectId, path: record.path, updatedAt: at.lastModified };
    if (unchanged && record.kind === 'binary') return { ...meta, kind: 'binary', size: at.size, sha256: record.sha256, blob: file };
    const kept = texts.get(record.path);
    if (kept && kept.at.size === at.size && kept.at.lastModified === at.lastModified) return { ...meta, kind: 'text', size: at.size, sha256: kept.sha256, text: kept.text };
    const bytes = await bytesOn(file);
    if (!bytes) return null;
    const content = await contentOf(record.path, bytes);
    if (content.text === undefined) return { ...meta, ...content, blob: file };
    texts.set(record.path, { at, text: content.text, sha256: content.sha256 });
    return { ...meta, ...content, text: content.text };
  }

  // Writes files to disk, then their records (a given id replaces the record at that path). A file on
  // disk that Mudrak doesn't show (ignored, over a limit) is never written over.
  async function put(files: { path: string; text?: string; blob?: Blob; id?: string }[]): Promise<FileEntry[]> {
    for (const file of files) assertSafe(file.path);
    if (new Set(files.map(f => f.path)).size !== files.length) throw new Error('The same path is written twice.');
    const shown = new Set((await live()).map(r => r.path));
    for (const file of files) {
      if (!shown.has(file.path) && (await existsOnDisk(root, file.path))) throw new PathExistsError(`${file.path} already exists on disk.`);
    }
    const written: { entry: FileEntry; at: ScanInfo }[] = [];
    for (const file of files) {
      const onDisk = await writeDisk(root, file.path, file.text ?? file.blob ?? new Blob([]));
      const bytes = file.text !== undefined ? new TextEncoder().encode(file.text) : await bytesOf(file.blob ?? new Blob([]));
      const sha256 = await sha256Hex(bytes);
      const content = file.text !== undefined ? { kind: 'text' as const, text: file.text } : { kind: 'binary' as const, blob: file.blob ?? new Blob([]) };
      written.push({ entry: { id: file.id ?? '', projectId, path: file.path, size: onDisk.size, sha256, updatedAt: onDisk.lastModified, ...content }, at: infoOf(onDisk) });
      if (file.text !== undefined) texts.set(file.path, { at: infoOf(onDisk), text: file.text, sha256 });
    }
    const current = await live();
    await change((tx, k) => written.flatMap(({ entry, at }) => {
      const existing = current.find(r => r.path === entry.path);
      entry.id ||= existing?.id ?? crypto.randomUUID();
      k.set(entry.path, at);
      const stale = existing && existing.id !== entry.id ? [tx.objectStore('files').delete(existing.id)] : [];
      return [...stale, tx.objectStore('files').put({ id: entry.id, projectId, path: entry.path, kind: entry.kind, size: entry.size, sha256: entry.sha256, updatedAt: entry.updatedAt })];
    }));
    return written.map(w => w.entry);
  }

  return {
    async listFiles(id) {
      own(id);
      const entries = await Promise.all((await live()).map(withContent));
      return entries.filter((e): e is FileEntry => e !== null);
    },
    async readFile(id, path) {
      own(id);
      const record = (await live()).find(r => r.path === path);
      return (record && (await withContent(record))) ?? undefined;
    },
    async writeText(id, path, text) {
      own(id);
      return (await put([{ path, text }]))[0];
    },
    async writeBinary(id, path, blob) {
      own(id);
      return (await put([{ path, blob }]))[0];
    },
    async writeMany(id, files) {
      own(id);
      return put(files);
    },

    async createFolder(id, path) {
      own(id);
      assertSafe(path);
      const taken = (await folderPaths()).includes(path) || (await live()).some(r => under(r.path, path)) || (await existsOnDisk(root, path));
      if (taken) throw new PathExistsError(`${path} already exists.`);
      await dirAt(root, path, true);
      await change(tx => [tx.objectStore('folders').put({ projectId, path })]);
    },
    async listFolders(id) {
      own(id);
      return folderPaths();
    },

    // A file, or a folder with everything in it; ids stay, so history and sync follow the move. A name
    // the disk already has (letter case included, on a disk that ignores it) is refused, since copying
    // onto it and removing the old one would delete the file.
    async renamePath(id, from, to) {
      own(id);
      assertSafe(to);
      const [current, folders] = await Promise.all([live(), folderPaths()]);
      const files = current.filter(r => under(r.path, from));
      const dirs = folders.filter(p => under(p, from));
      if (files.length === 0 && dirs.length === 0 && !(await existsOnDisk(root, from))) throw new NotFoundError(`${from} doesn't exist.`);
      if (to === from) return;
      if (under(to, from)) throw new Error(`${from} can't move inside itself.`);
      if (current.some(r => !under(r.path, from) && under(r.path, to)) || folders.some(p => !under(p, from) && under(p, to)) || (await existsOnDisk(root, to))) {
        throw new PathExistsError(`${to} already exists.`);
      }
      const copied = await moveOnDisk(root, from, to);
      const project = await db.get('projects', projectId);
      await change((tx, k) => [
        ...files.map(r => {
          const path = moved(r.path, from, to);
          const file = copied.get(path);
          k.delete(r.path);
          if (file) k.set(path, infoOf(file));
          texts.delete(r.path);
          return tx.objectStore('files').put({ ...r, path, updatedAt: file?.lastModified ?? r.updatedAt });
        }),
        ...dirs.map(p => tx.objectStore('folders').delete([projectId, p])),
        ...dirs.map(p => tx.objectStore('folders').put({ projectId, path: moved(p, from, to) })),
      ], project && under(project.mainFile, from) ? { mainFile: moved(project.mainFile, from, to) } : {});
    },

    // The files Mudrak shows go to Trash with their content, then leave the disk; a folder keeps
    // anything else it holds (pruneFolder).
    async trashPath(id, path) {
      own(id);
      const [current, folders] = await Promise.all([live(), folderPaths()]);
      const files = current.filter(r => under(r.path, path));
      const dirs = folders.filter(p => under(p, path));
      if (files.length === 0 && dirs.length === 0) throw new NotFoundError(`${path} doesn't exist.`);
      const now = Date.now();
      const copies: StoredFileEntry[] = [];
      const staying = new Set<string>();
      for (const r of files) {
        const file = await readDisk(root, r.path);
        const bytes = file && (await bytesOn(file));
        if (!file || !bytes) {
          // Gone from disk: nothing to keep. There but unreadable: it can't go to Trash, so it stays.
          if (await existsOnDisk(root, r.path)) staying.add(r.id);
          continue;
        }
        const content = await contentOf(r.path, bytes);
        copies.push({ ...r, ...content, ...(content.text === undefined ? { blob: new Blob([bytes as Uint8Array<ArrayBuffer>]) } : {}), updatedAt: file.lastModified, trashedAt: now });
      }
      const leaving = files.filter(r => !staying.has(r.id));
      await change((tx, k) => [
        ...leaving.map(r => {
          k.delete(r.path);
          texts.delete(r.path);
          const copy = copies.find(c => c.id === r.id);
          return copy ? tx.objectStore('files').put(copy) : tx.objectStore('files').delete(r.id);
        }),
        ...dirs.map(p => tx.objectStore('folders').delete([projectId, p])),
      ]);
      for (const r of leaving) await removePath(root, r.path, false).catch((err: unknown) => (isNotFound(err) ? undefined : Promise.reject(err)));
      if (!files.some(r => r.path === path)) await pruneFolder(root, path);
    },

    // Back at its old path, or at 'name (2).ext' (and so on) when that path is taken now.
    async restorePath(id, fileId) {
      own(id);
      const stored = await db.get('files', fileId);
      if (!stored || stored.projectId !== projectId || stored.trashedAt === undefined) throw new NotFoundError(`No trashed file ${fileId}.`);
      const [current, folders] = await Promise.all([live(), folderPaths()]);
      const taken = async (p: string) => current.some(r => under(r.path, p)) || folders.some(f => under(f, p)) || (await existsOnDisk(root, p));
      let path = stored.path;
      for (let n = 2; await taken(path); n++) path = numberedPath(stored.path, n);
      const entry = fromStored(stored);
      const file = await writeDisk(root, path, entry.text ?? entry.blob ?? new Blob([]));
      await change((tx, k) => {
        k.set(path, infoOf(file));
        return [tx.objectStore('files').put({ id: stored.id, projectId, path, kind: stored.kind, size: file.size, sha256: stored.sha256, updatedAt: file.lastModified })];
      });
      return path;
    },
    async listTrashedFiles(id) {
      own(id);
      return (await records()).filter(f => f.trashedAt !== undefined).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0)).map(fromStored);
    },

    // Walks the folder with the import's rules, reads what is new or changed (a file it can't read is
    // left out), and brings the records, the folders and the scan info up to date in one transaction;
    // a scan that finds nothing writes nothing.
    async scan() {
      const k = await loadKnown();
      const { files: found, dirs } = await walk(root);
      const scanned = keepScanned(found);
      const current = await live();
      const recordFor = new Map(current.map(r => [r.path, r]));
      const first = diffScan(k, scanned);
      const fresh = new Set([...first.added, ...first.changed]);
      const contents = new Map<string, Content>();
      for (const path of [...scanned.keys()].filter(p => fresh.has(p) || !recordFor.has(p))) {
        const file = await readDisk(root, path);
        const bytes = file && (await bytesOn(file));
        if (!file || !bytes) scanned.delete(path);
        else {
          contents.set(path, await contentOf(path, bytes));
          scanned.set(path, infoOf(file));
        }
      }
      const diff = diffScan(k, scanned);
      const folders = await folderPaths();
      const goneDirs = folders.filter(p => !dirs.includes(p));
      const newDirs = dirs.filter(p => !folders.includes(p));
      if (contents.size + diff.removed.length + goneDirs.length + newDirs.length === 0) return diff;
      await change(tx => [
        ...[...contents].map(([path, c]) => tx.objectStore('files').put({ id: recordFor.get(path)?.id ?? crypto.randomUUID(), projectId, path, kind: c.kind, size: c.size, sha256: c.sha256, updatedAt: scanned.get(path)?.lastModified ?? Date.now() })),
        ...current.filter(r => !scanned.has(r.path)).map(r => tx.objectStore('files').delete(r.id)),
        ...goneDirs.map(p => tx.objectStore('folders').delete([projectId, p])),
        ...newDirs.map(p => tx.objectStore('folders').put({ projectId, path: p })),
      ], {}, new Map(scanned));
      for (const path of diff.removed) texts.delete(path);
      return diff;
    },

    async isChangedOnDisk(path) {
      const was = (await loadKnown()).get(path);
      const file = await readDisk(root, path);
      if (!file) return was !== undefined;
      return was === undefined || was.size !== file.size || was.lastModified !== file.lastModified;
    },
  };
}
