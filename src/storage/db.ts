import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { DB } from '../core/constants';
import type { FileEntry, FolderEntry, FontEntry, HistoryEntry, PackageEntry, Project, SyncRecord } from '../core/types';

// IndexedDB `mudrak`, version 1 (spec §15). The stores, key paths and indexes are a contract: a
// change needs a new version with a tested migration.

// A file as it is kept: a binary file's content is a Blob, or its bytes where the browser won't store a
// Blob (WebKit in a private window; ./blobs). Readers get a FileEntry, whose `blob` is always a Blob.
export type StoredFileEntry = Omit<FileEntry, 'blob'> & { blob?: Blob | ArrayBuffer };

// A package as it is kept: `tarGz` is a Blob, or its bytes where the browser won't store a Blob (./blobs).
export type StoredPackageEntry = Omit<PackageEntry, 'tarGz'> & { tarGz: Blob | ArrayBuffer };

// A font file as it is kept: `blob` is a Blob, or its bytes where the browser won't store a Blob (./blobs).
export type StoredFontEntry = Omit<FontEntry, 'blob'> & { blob: Blob | ArrayBuffer };

export interface MudrakSchema extends DBSchema {
  projects: { key: string; value: Project };
  files: { key: string; value: StoredFileEntry; indexes: { byProject: string; byProjectPath: [string, string] } };
  folders: { key: [string, string]; value: FolderEntry; indexes: { byProject: string } };
  sync: { key: string; value: SyncRecord; indexes: { byProject: string } };
  history: { key: string; value: HistoryEntry; indexes: { byFile: string; byProject: string } };
  packages: { key: string; value: StoredPackageEntry };
  fonts: { key: string; value: StoredFontEntry; indexes: { byProject: string } };
  handles: { key: string; value: { key: string; handle: FileSystemDirectoryHandle } };
  kv: { key: string; value: { key: string; value: unknown } };
}

function createVersion1(db: IDBPDatabase<MudrakSchema>): void {
  db.createObjectStore('projects', { keyPath: 'id' });
  const files = db.createObjectStore('files', { keyPath: 'id' });
  files.createIndex('byProject', 'projectId');
  // Not unique: a trashed file may share its path with a live one.
  files.createIndex('byProjectPath', ['projectId', 'path']);
  db.createObjectStore('folders', { keyPath: ['projectId', 'path'] }).createIndex('byProject', 'projectId');
  db.createObjectStore('sync', { keyPath: 'fileId' }).createIndex('byProject', 'projectId');
  const history = db.createObjectStore('history', { keyPath: 'id' });
  history.createIndex('byFile', 'fileId');
  history.createIndex('byProject', 'projectId');
  db.createObjectStore('packages', { keyPath: 'spec' });
  db.createObjectStore('fonts', { keyPath: 'id' }).createIndex('byProject', 'projectId');
  db.createObjectStore('handles', { keyPath: 'key' });
  db.createObjectStore('kv', { keyPath: 'key' });
}

export function openMudrakDb(name: string = DB.name): Promise<IDBPDatabase<MudrakSchema>> {
  return openDB<MudrakSchema>(name, DB.version, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) createVersion1(db);
    },
  });
}

// When the browser's IndexedDB can't be opened (blocked by a setting or a private mode), the same
// schema opens in memory from fake-indexeddb, loaded only then, and the page warns that nothing is
// kept (spec §8.4). `persistent` says which one this is.
export async function openMudrakDbOrFallback(): Promise<{ db: IDBPDatabase<MudrakSchema>; persistent: boolean }> {
  try {
    return { db: await openMudrakDb(), persistent: true };
  } catch {
    // Every IndexedDB global is replaced, as `fake-indexeddb/auto` does: idb checks results with
    // `instanceof IDBRequest` and the like, which the in-memory objects only pass against their own
    // classes. In a page `indexedDB` is a getter on the global object, so each is redefined.
    const memory: Record<string, unknown> = { ...(await import('fake-indexeddb')) };
    for (const [name, value] of Object.entries(memory)) {
      if (name === 'indexedDB' || name.startsWith('IDB')) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    return { db: await openMudrakDb(), persistent: false };
  }
}
