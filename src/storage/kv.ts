import type { IDBPDatabase } from 'idb';
import type { ProjectId } from '../core/types';
import type { MudrakSchema } from './db';

// Small values that belong to no project (the `kv` store), such as when a project last had a copy
// outside this browser (spec §8.4).

export async function getKv<T>(db: IDBPDatabase<MudrakSchema>, key: string): Promise<T | undefined> {
  return (await db.get('kv', key))?.value as T | undefined;
}

export async function setKv(db: IDBPDatabase<MudrakSchema>, key: string, value: unknown): Promise<void> {
  await db.put('kv', { key, value });
}

export const markSafeCopy = (db: IDBPDatabase<MudrakSchema>, projectId: ProjectId, now: number): Promise<void> =>
  setKv(db, `safeCopy:${projectId}`, now);

export const getSafeCopy = (db: IDBPDatabase<MudrakSchema>, projectId: ProjectId): Promise<number | undefined> =>
  getKv<number>(db, `safeCopy:${projectId}`);
