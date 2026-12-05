import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { DB } from '../core/constants';
import type { FileEntry, FolderEntry, FontEntry, HistoryEntry, PackageEntry, Project, SyncRecord } from '../core/types';

// IndexedDB `mudrak`, version 1 (spec §15). The stores, key paths and indexes are a contract: a
// change needs a new version with a tested migration.

export interface MudrakSchema extends DBSchema {
  projects: { key: string; value: Project };
  files: { key: string; value: FileEntry; indexes: { byProject: string; byProjectPath: [string, string] } };
  folders: { key: [string, string]; value: FolderEntry; indexes: { byProject: string } };
  sync: { key: string; value: SyncRecord; indexes: { byProject: string } };
  history: { key: string; value: HistoryEntry; indexes: { byFile: string; byProject: string } };
  packages: { key: string; value: PackageEntry };
  fonts: { key: string; value: FontEntry; indexes: { byProject: string } };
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
