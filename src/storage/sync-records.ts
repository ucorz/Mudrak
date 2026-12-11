import type { IDBPDatabase } from 'idb';
import type { FileId, ProjectId, SyncRecord } from '../core/types';
import type { MudrakSchema } from './db';

// What the last sync saw of each file (spec §11.4, §15): the `sync` store, keyed by file id. A full
// disk surfaces as IndexedDB's QuotaExceededError, which `isStorageFull` recognises.
export interface SyncRecordStore {
  list(projectId: ProjectId): Promise<SyncRecord[]>;
  get(fileId: FileId): Promise<SyncRecord | undefined>;
  put(r: SyncRecord): Promise<void>;
  remove(fileId: FileId): Promise<void>;
}

export function createSyncRecordStore(db: IDBPDatabase<MudrakSchema>): SyncRecordStore {
  return {
    list: projectId => db.getAllFromIndex('sync', 'byProject', projectId),
    get: fileId => db.get('sync', fileId),
    async put(r) { await db.put('sync', r); },
    remove: fileId => db.delete('sync', fileId),
  };
}
