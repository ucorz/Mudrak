import type { IDBPDatabase } from 'idb';
import { packFileId } from '../core/font-packs';
import type { FontEntry } from '../core/types';
import { canStoreBlobs } from './blobs';
import type { MudrakSchema, StoredFontEntry } from './db';

// The font packs a user downloaded (spec §6.3, §15), kept in the `fonts` store with `projectId: null`.
// Like files and packages, a font is a Blob, or its bytes where the browser refuses to store Blobs
// (./blobs); readers always get a Blob.

export interface FontStore {
  listPacks(): Promise<FontEntry[]>;                         // projectId null
  putPackFile(packId: string, fileName: string, blob: Blob): Promise<FontEntry>;   // id `${packId}/${fileName}`
  removePack(packId: string): Promise<void>;
}

function fromStored(stored: StoredFontEntry): FontEntry {
  return { ...stored, blob: stored.blob instanceof Blob ? stored.blob : new Blob([stored.blob]) };
}

// Every id of a pack starts with `${packId}/`, and '￿' sorts after any character a file name uses.
const packRange = (packId: string) => IDBKeyRange.bound(packFileId(packId, ''), packFileId(packId, '￿'));

export function createFontStore(db: IDBPDatabase<MudrakSchema>, opts: { blobs?: boolean } = {}): FontStore {
  let blobsKept: Promise<boolean> | null = opts.blobs === undefined ? null : Promise.resolve(opts.blobs);
  return {
    // `null` isn't a valid IndexedDB key, so pack files never appear in the `byProject` index.
    async listPacks() {
      return (await db.getAll('fonts')).filter(e => e.projectId === null).map(fromStored);
    },
    async putPackFile(packId, fileName, blob) {
      const entry: FontEntry = { id: packFileId(packId, fileName), projectId: null, fileName, blob, size: blob.size };
      const kept = await (blobsKept ??= canStoreBlobs(db));
      await db.put('fonts', kept ? entry : { ...entry, blob: await blob.arrayBuffer() });
      return entry;
    },
    async removePack(packId) {
      await db.delete('fonts', packRange(packId));
    },
  };
}
