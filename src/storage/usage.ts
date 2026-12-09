import type { IDBPDatabase } from 'idb';
import type { MudrakSchema } from './db';

// Storage durability (spec §8.4). Persistence keeps the browser from evicting the projects under
// storage pressure; the estimate is the whole origin's (every ucorz app shares it), and Mudrak's
// share is summed from its own stores.

const storageOf = (): StorageManager | undefined => globalThis.navigator?.storage;

// True when storage is persistent, already or now. Asks only when it isn't yet.
export async function requestPersistence(storage: StorageManager | undefined = storageOf()): Promise<boolean> {
  if (!storage || typeof storage.persist !== 'function') return false;
  if (typeof storage.persisted === 'function' && await storage.persisted()) return true;
  return storage.persist();
}

export async function estimateUsage(storage: StorageManager | undefined = storageOf()): Promise<{ usage: number; quota: number } | null> {
  if (!storage || typeof storage.estimate !== 'function') return null;
  const { usage = 0, quota = 0 } = await storage.estimate();
  return { usage, quota };
}

// Files, history, packages and fonts. A history entry has no size field: its text is counted in
// UTF-8 bytes, a binary by its Blob.
export async function mudrakShare(db: IDBPDatabase<MudrakSchema>): Promise<number> {
  const encoder = new TextEncoder();
  const [files, history, packages, fonts] = await Promise.all([
    db.getAll('files'), db.getAll('history'), db.getAll('packages'), db.getAll('fonts'),
  ]);
  const sum = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0);
  return sum(files.map(f => f.size))
    + sum(history.map(h => (h.text !== undefined ? encoder.encode(h.text).byteLength : h.blob?.size ?? 0)))
    + sum(packages.map(p => p.size))
    + sum(fonts.map(f => f.size));
}
