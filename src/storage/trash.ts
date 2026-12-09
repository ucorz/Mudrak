import type { IDBPDatabase } from 'idb';
import type { FileId } from '../core/types';
import type { MudrakSchema } from './db';

// "Delete forever" for one file in Trash (spec §9.3): the file and its history go, as in
// `purgeExpired`; its sync record stays, so a later sync can tell Drive. A file that isn't in Trash
// is left alone. Returns whether it was deleted.
export async function purgeTrashedFile(db: IDBPDatabase<MudrakSchema>, fileId: FileId): Promise<boolean> {
  const tx = db.transaction(['files', 'history'], 'readwrite');
  const file = await tx.objectStore('files').get(fileId);
  if (!file || file.trashedAt === undefined) {
    await tx.done;
    return false;
  }
  await tx.objectStore('files').delete(fileId);
  const versions = await tx.objectStore('history').index('byFile').getAllKeys(fileId);
  await Promise.all(versions.map(key => tx.objectStore('history').delete(key)));
  await tx.done;
  return true;
}
