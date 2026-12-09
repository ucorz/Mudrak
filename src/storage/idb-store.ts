import type { IDBPDatabase, IDBPTransaction } from 'idb';
import { ENGINE, TRASH } from '../core/constants';
import { sha256Hex } from '../core/hash';
import { numberedPath } from '../core/paths';
import type { FileEntry, Project } from '../core/types';
import { asEntry, atRest, canStoreBlobs, type Content, fromStored } from './blobs';
import type { MudrakSchema } from './db';
import { NotFoundError, PathExistsError, StorageFullError } from './errors';
import type { ProjectStore } from './project-store';

// Projects whose files live in IndexedDB (storage 'idb', spec §7.1, §15). Hashes are computed before
// a transaction opens, because awaiting anything but IndexedDB inside one lets it commit early. Every
// method that changes data does it in one transaction, so it happens whole or not at all.

// Until M2-T02 brings the full path rules, a path must at least be relative and stay in the project.
function assertPath(path: string): void {
  const segments = path.split('/');
  const control = [...path].some(ch => ch.charCodeAt(0) < 0x20);
  const unsafe = path.includes('\\') || control || segments.some(s => s === '' || s === '.' || s === '..');
  if (unsafe) throw new Error(`Unsafe path: ${JSON.stringify(path)}`);
}

async function contentOf(file: { text?: string; blob?: Blob }): Promise<Content> {
  if (file.text !== undefined) {
    const bytes = new TextEncoder().encode(file.text);
    return { kind: 'text', text: file.text, size: bytes.byteLength, sha256: await sha256Hex(bytes) };
  }
  const blob = file.blob ?? new Blob([]);
  const bytes = await blob.arrayBuffer();
  return { kind: 'binary', blob, bytes, size: blob.size, sha256: await sha256Hex(new Uint8Array(bytes)) };
}

const live = <T extends { trashedAt?: number }>(items: T[]) => items.filter(item => item.trashedAt === undefined);
const untrash = <T extends { trashedAt?: number }>(item: T): T => {
  const copy = { ...item };
  delete copy.trashedAt;
  return copy;
};
// A path is the folder itself or inside it.
const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const moved = (path: string, from: string, to: string) => `${to}${path.slice(from.length)}`;

// A full disk becomes StorageFullError wherever it happens, so the app can say so (spec §14).
async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') throw new StorageFullError(err.message);
    throw err;
  }
}

const ALL = ['projects', 'files', 'folders', 'history', 'sync', 'fonts'] as const;
type AllTx = IDBPTransaction<MudrakSchema, (typeof ALL)[number][], 'readwrite'>;

// Everything stored for a project. Sync records go too: the Drive copy is not touched.
async function purgeIn(tx: AllTx, projectId: string): Promise<void> {
  await tx.objectStore('projects').delete(projectId);
  for (const name of ['files', 'folders', 'history', 'sync', 'fonts'] as const) {
    const keys = await tx.objectStore(name).index('byProject').getAllKeys(projectId);
    await Promise.all(keys.map(key => tx.objectStore(name).delete(key)));
  }
}

// `blobs` says whether this browser stores Blobs; left out, the store asks on its first binary write
// (./blobs). Tests set it.
export function createIdbStore(db: IDBPDatabase<MudrakSchema>, opts: { blobs?: boolean } = {}): ProjectStore {
  let blobsKept: Promise<boolean> | null = opts.blobs === undefined ? null : Promise.resolve(opts.blobs);
  const keepsBlobs = (contents: Content[]) => (contents.some(c => c.blob) ? (blobsKept ??= canStoreBlobs(db)) : Promise.resolve(true));
  // The project and its live files and folders, read inside a transaction that can write all three.
  const open = async (projectId: string) => {
    const tx = db.transaction(['projects', 'files', 'folders'], 'readwrite');
    const project = await tx.objectStore('projects').get(projectId);
    if (!project) throw new NotFoundError(`No project ${projectId}.`);
    const files = live(await tx.objectStore('files').index('byProject').getAll(projectId));
    const folders = (await tx.objectStore('folders').index('byProject').getAll(projectId)).map(f => f.path);
    const touch = (patch: Partial<Project> = {}) => tx.objectStore('projects').put({ ...project, ...patch, updatedAt: Date.now() });
    return { tx, project, files, folders, touch };
  };

  const writeAll = async (projectId: string, items: { path: string; id?: string; content: Content }[]) => {
    const blobs = await keepsBlobs(items.map(item => item.content));
    return guard(async () => writeIn(projectId, items, blobs));
  };
  const writeIn = async (projectId: string, items: { path: string; id?: string; content: Content }[], blobs: boolean) => {
    const { tx, files, touch } = await open(projectId);
    const now = Date.now();
    const store = tx.objectStore('files');
    const entries: FileEntry[] = [];
    const work: Promise<unknown>[] = [];
    for (const item of items) {
      const existing = files.find(f => f.path === item.path);
      // A given id replaces the file at that path instead of sitting beside it.
      if (existing && item.id && item.id !== existing.id) work.push(store.delete(existing.id));
      const id = item.id ?? existing?.id ?? crypto.randomUUID();
      entries.push({ id, projectId, path: item.path, ...asEntry(item.content), updatedAt: now });
      work.push(store.put({ id, projectId, path: item.path, ...atRest(item.content, blobs), updatedAt: now }));
    }
    await Promise.all([...work, touch(), tx.done]);
    return entries;
  };

  return {
    async listProjects() {
      return live(await db.getAll('projects')).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    getProject: id => db.get('projects', id),

    // Every path is checked before anything is written, and every write is in one transaction with
    // `add`, so a project is stored whole or not at all, and a reused id never overwrites anything.
    async createProject(input) {
      for (const file of input.files) assertPath(file.path);
      for (const folder of input.folders ?? []) assertPath(folder);
      const contents = await Promise.all(input.files.map(contentOf));
      const blobs = await keepsBlobs(contents);
      return guard(async () => {
        const now = Date.now();
        const project: Project = {
          id: input.id ?? crypto.randomUUID(), name: input.name, mainFile: input.mainFile, storage: 'idb',
          createdAt: now, updatedAt: now, origin: input.origin, sync: { enabled: false }, typstVersion: ENGINE.typstVersion,
        };
        const tx = db.transaction(['projects', 'files', 'folders'], 'readwrite');
        await Promise.all([
          tx.objectStore('projects').add(project),
          ...input.files.map((file, i) => tx.objectStore('files').add({
            id: file.id ?? crypto.randomUUID(), projectId: project.id, path: file.path, ...atRest(contents[i], blobs), updatedAt: now,
          })),
          ...(input.folders ?? []).map(path => tx.objectStore('folders').add({ projectId: project.id, path })),
          tx.done,
        ]);
        return project;
      });
    },

    updateProject: (id, patch) => guard(async () => {
      const tx = db.transaction('projects', 'readwrite');
      const project = await tx.store.get(id);
      if (!project) throw new NotFoundError(`No project ${id}.`);
      const updated: Project = { ...project, ...patch, updatedAt: Date.now() };
      await Promise.all([tx.store.put(updated), tx.done]);
      return updated;
    }),

    async listFiles(projectId) {
      return live(await db.getAllFromIndex('files', 'byProject', projectId)).map(fromStored);
    },
    async readFile(projectId, path) {
      const [file] = live(await db.getAllFromIndex('files', 'byProjectPath', [projectId, path]));
      return file && fromStored(file);
    },
    async writeText(projectId, path, text) {
      assertPath(path);
      return (await writeAll(projectId, [{ path, content: await contentOf({ text }) }]))[0];
    },
    async writeBinary(projectId, path, blob) {
      assertPath(path);
      return (await writeAll(projectId, [{ path, content: await contentOf({ blob }) }]))[0];
    },
    async writeMany(projectId, files) {
      for (const file of files) assertPath(file.path);
      if (new Set(files.map(f => f.path)).size !== files.length) throw new Error('The same path is written twice.');
      const contents = await Promise.all(files.map(contentOf));
      return writeAll(projectId, files.map((file, i) => ({ path: file.path, id: file.id, content: contents[i] })));
    },

    duplicateProject: (id, name) => guard(async () => {
      const { tx, project, files, folders } = await open(id);
      const now = Date.now();
      const copy: Project = { ...untrash(project), id: crypto.randomUUID(), name, createdAt: now, updatedAt: now, sync: { enabled: false } };
      await Promise.all([
        tx.objectStore('projects').add(copy),
        ...files.map(f => tx.objectStore('files').add({ ...f, id: crypto.randomUUID(), projectId: copy.id, updatedAt: now })),
        ...folders.map(path => tx.objectStore('folders').add({ projectId: copy.id, path })),
        tx.done,
      ]);
      return copy;
    }),

    trashProject: id => guard(async () => {
      const { tx, touch } = await open(id);
      await Promise.all([touch({ trashedAt: Date.now() }), tx.done]);
    }),
    restoreProject: id => guard(async () => {
      const tx = db.transaction('projects', 'readwrite');
      const project = await tx.store.get(id);
      if (!project) throw new NotFoundError(`No project ${id}.`);
      await Promise.all([tx.store.put({ ...untrash(project), updatedAt: Date.now() }), tx.done]);
    }),
    purgeProject: id => guard(async () => {
      const tx = db.transaction([...ALL], 'readwrite');
      await Promise.all([purgeIn(tx, id), tx.done]);
    }),
    async listTrashedProjects() {
      return (await db.getAll('projects')).filter(p => p.trashedAt !== undefined).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
    },

    async createFolder(projectId, path) {
      assertPath(path);
      return guard(async () => {
        const { tx, files, folders, touch } = await open(projectId);
        if (folders.includes(path) || files.some(f => under(f.path, path))) throw new PathExistsError(`${path} already exists.`);
        await Promise.all([tx.objectStore('folders').add({ projectId, path }), touch(), tx.done]);
      });
    },
    async listFolders(projectId) {
      return (await db.getAllFromIndex('folders', 'byProject', projectId)).map(f => f.path).sort();
    },

    // A file, or a folder with everything in it. File ids stay, so history and sync follow the move.
    async renamePath(projectId, from, to) {
      assertPath(to);
      return guard(async () => {
        const { tx, project, files, folders, touch } = await open(projectId);
        const movingFiles = files.filter(f => under(f.path, from));
        const movingFolders = folders.filter(p => under(p, from));
        if (movingFiles.length === 0 && movingFolders.length === 0) throw new NotFoundError(`${from} doesn't exist.`);
        if (to === from) return;
        if (under(to, from)) throw new Error(`${from} can't move inside itself.`);
        const taken = files.some(f => !under(f.path, from) && under(f.path, to)) || folders.some(p => !under(p, from) && under(p, to));
        if (taken) throw new PathExistsError(`${to} already exists.`);
        const now = Date.now();
        await Promise.all([
          ...movingFiles.map(f => tx.objectStore('files').put({ ...f, path: moved(f.path, from, to), updatedAt: now })),
          ...movingFolders.map(p => tx.objectStore('folders').delete([projectId, p])),
          ...movingFolders.map(p => tx.objectStore('folders').put({ projectId, path: moved(p, from, to) })),
          touch(under(project.mainFile, from) ? { mainFile: moved(project.mainFile, from, to) } : {}),
          tx.done,
        ]);
      });
    },

    trashPath: (projectId, path) => guard(async () => {
      const { tx, files, folders, touch } = await open(projectId);
      const targets = files.filter(f => under(f.path, path));
      const folderTargets = folders.filter(p => under(p, path));
      if (targets.length === 0 && folderTargets.length === 0) throw new NotFoundError(`${path} doesn't exist.`);
      const now = Date.now();
      await Promise.all([
        ...targets.map(f => tx.objectStore('files').put({ ...f, trashedAt: now })),
        ...folderTargets.map(p => tx.objectStore('folders').delete([projectId, p])),
        touch(),
        tx.done,
      ]);
    }),

    // Back at its old path, or at 'name (2).ext' (and so on) when that path is taken now.
    restorePath: (projectId, fileId) => guard(async () => {
      const { tx, files, folders, touch } = await open(projectId);
      const file = await tx.objectStore('files').get(fileId);
      if (!file || file.projectId !== projectId || file.trashedAt === undefined) throw new NotFoundError(`No trashed file ${fileId}.`);
      const taken = (p: string) => files.some(f => under(f.path, p)) || folders.some(f => under(f, p));
      let path = file.path;
      for (let n = 2; taken(path); n++) path = numberedPath(file.path, n);
      await Promise.all([tx.objectStore('files').put({ ...untrash(file), path, updatedAt: Date.now() }), touch(), tx.done]);
      return path;
    }),

    async listTrashedFiles(projectId) {
      const files = await db.getAllFromIndex('files', 'byProject', projectId);
      return files.filter(f => f.trashedAt !== undefined).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0)).map(fromStored);
    },

    // Projects and files trashed more than TRASH.maxAgeDays ago; returns how many went. A purged
    // file's history goes with it; its sync record stays for M5 to propagate the deletion.
    purgeExpired: now => guard(async () => {
      const cutoff = now - TRASH.maxAgeDays * 86_400_000;
      const tx = db.transaction([...ALL], 'readwrite');
      const expired = (item: { trashedAt?: number }) => item.trashedAt !== undefined && item.trashedAt < cutoff;
      const projects = (await tx.objectStore('projects').getAll()).filter(expired);
      const gone = new Set(projects.map(p => p.id));
      const files = (await tx.objectStore('files').getAll()).filter(f => expired(f) && !gone.has(f.projectId));
      for (const project of projects) await purgeIn(tx, project.id);
      for (const file of files) {
        await tx.objectStore('files').delete(file.id);
        const history = await tx.objectStore('history').index('byFile').getAllKeys(file.id);
        await Promise.all(history.map(key => tx.objectStore('history').delete(key)));
      }
      await tx.done;
      return projects.length + files.length;
    }),
  };
}
