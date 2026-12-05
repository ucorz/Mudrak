import type { IDBPDatabase } from 'idb';
import { ENGINE } from '../core/constants';
import { sha256Hex } from '../core/hash';
import type { FileEntry, Project } from '../core/types';
import type { MudrakSchema } from './db';
import type { ProjectStore } from './project-store';

// Projects whose files live in IndexedDB (storage 'idb', spec §7.1, §15). Hashes are computed before
// a transaction opens, because awaiting anything but IndexedDB inside one lets it commit early.

// Until M2-T02 brings the full path rules, a path must at least be relative and stay in the project.
function assertPath(path: string): void {
  const segments = path.split('/');
  const control = [...path].some(ch => ch.charCodeAt(0) < 0x20);
  const unsafe = path.includes('\\') || control || segments.some(s => s === '' || s === '.' || s === '..');
  if (unsafe) throw new Error(`Unsafe path: ${JSON.stringify(path)}`);
}

type Content = Pick<FileEntry, 'kind' | 'size' | 'sha256' | 'text' | 'blob'>;

async function contentOf(file: { text?: string; blob?: Blob }): Promise<Content> {
  if (file.text !== undefined) {
    const bytes = new TextEncoder().encode(file.text);
    return { kind: 'text', text: file.text, size: bytes.byteLength, sha256: await sha256Hex(bytes) };
  }
  const blob = file.blob ?? new Blob([]);
  return { kind: 'binary', blob, size: blob.size, sha256: await sha256Hex(new Uint8Array(await blob.arrayBuffer())) };
}

const live = <T extends { trashedAt?: number }>(items: T[]) => items.filter(item => item.trashedAt === undefined);

export function createIdbStore(db: IDBPDatabase<MudrakSchema>): ProjectStore {
  const write = async (projectId: string, path: string, content: Content): Promise<FileEntry> => {
    assertPath(path);
    const now = Date.now();
    const tx = db.transaction(['projects', 'files'], 'readwrite');
    const project = await tx.objectStore('projects').get(projectId);
    if (!project) throw new Error(`No project ${projectId}.`);
    const [existing] = live(await tx.objectStore('files').index('byProjectPath').getAll([projectId, path]));
    const entry: FileEntry = { id: existing?.id ?? crypto.randomUUID(), projectId, path, ...content, updatedAt: now };
    await Promise.all([tx.objectStore('files').put(entry), tx.objectStore('projects').put({ ...project, updatedAt: now }), tx.done]);
    return entry;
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
      const now = Date.now();
      const project: Project = {
        id: input.id ?? crypto.randomUUID(), name: input.name, mainFile: input.mainFile, storage: 'idb',
        createdAt: now, updatedAt: now, origin: input.origin, sync: { enabled: false }, typstVersion: ENGINE.typstVersion,
      };
      const tx = db.transaction(['projects', 'files', 'folders'], 'readwrite');
      await Promise.all([
        tx.objectStore('projects').add(project),
        ...input.files.map((file, i) => tx.objectStore('files').add({
          id: file.id ?? crypto.randomUUID(), projectId: project.id, path: file.path, ...contents[i], updatedAt: now,
        })),
        ...(input.folders ?? []).map(path => tx.objectStore('folders').add({ projectId: project.id, path })),
        tx.done,
      ]);
      return project;
    },

    async updateProject(id, patch) {
      const tx = db.transaction('projects', 'readwrite');
      const project = await tx.store.get(id);
      if (!project) throw new Error(`No project ${id}.`);
      const updated: Project = { ...project, ...patch, updatedAt: Date.now() };
      await Promise.all([tx.store.put(updated), tx.done]);
      return updated;
    },

    async listFiles(projectId) {
      return live(await db.getAllFromIndex('files', 'byProject', projectId));
    },
    async readFile(projectId, path) {
      return live(await db.getAllFromIndex('files', 'byProjectPath', [projectId, path]))[0];
    },
    writeText: async (projectId, path, text) => write(projectId, path, await contentOf({ text })),
    writeBinary: async (projectId, path, blob) => write(projectId, path, await contentOf({ blob })),
  };
}
