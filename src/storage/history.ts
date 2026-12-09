import type { IDBPDatabase } from 'idb';
import { HISTORY } from '../core/constants';
import type { FileId, HistoryEntry } from '../core/types';
import type { MudrakSchema } from './db';

// Local history (spec §9.3): versions of a file in the `history` store. A version is saved on every
// Mod+S, at most every 2 minutes while editing, and before a restore; each file keeps its newest 50,
// none older than 30 days.

const DAY_MS = 86_400_000;

// At least HISTORY.minIntervalMs since the last save.
export function shouldSaveInterval(lastSavedAt: number | undefined, now: number): boolean {
  return lastSavedAt === undefined || now - lastSavedAt >= HISTORY.minIntervalMs;
}

export async function saveVersion(db: IDBPDatabase<MudrakSchema>, e: Omit<HistoryEntry, 'id' | 'createdAt'> & { createdAt?: number }): Promise<void> {
  await db.put('history', { ...e, id: crypto.randomUUID(), createdAt: e.createdAt ?? Date.now() });
}

// Newest first.
export async function listVersions(db: IDBPDatabase<MudrakSchema>, fileId: FileId): Promise<HistoryEntry[]> {
  return (await db.getAllFromIndex('history', 'byFile', fileId)).sort((a, b) => b.createdAt - a.createdAt);
}

// Keeps at most HISTORY.maxPerFile versions per file and none older than HISTORY.maxAgeDays.
// Returns how many were deleted.
export async function pruneHistory(db: IDBPDatabase<MudrakSchema>, now: number): Promise<number> {
  const cutoff = now - HISTORY.maxAgeDays * DAY_MS;
  const tx = db.transaction('history', 'readwrite');
  const byFile = new Map<string, HistoryEntry[]>();
  for (const entry of await tx.store.getAll()) byFile.set(entry.fileId, [...(byFile.get(entry.fileId) ?? []), entry]);
  const doomed = [...byFile.values()].flatMap(entries => entries
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((entry, i) => i >= HISTORY.maxPerFile || entry.createdAt < cutoff));
  await Promise.all(doomed.map(entry => tx.store.delete(entry.id)));
  await tx.done;
  return doomed.length;
}
