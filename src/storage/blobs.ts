import type { IDBPDatabase } from 'idb';
import type { FileEntry } from '../core/types';
import type { MudrakSchema, StoredFileEntry } from './db';

// Binary content at rest (owner's decision, 2026-12-08). WebKit won't keep a Blob in IndexedDB in
// a private (ephemeral) session: "Error preparing Blob/File data to be stored in object store". The
// store asks once per page, on its first binary write, with a Blob put in a transaction it always
// aborts. Where Blobs are refused, a file's bytes are stored instead, in the same field; readers turn
// them back into a Blob, so callers never see the difference and the database version is unchanged.
// Everywhere else Blobs stay, which browsers keep on disk and read lazily.

const PROBE_KEY = 'mudrak:blob-probe';

export async function canStoreBlobs(db: IDBPDatabase<MudrakSchema>): Promise<boolean> {
  const tx = db.transaction('kv', 'readwrite');
  // The transaction is aborted on purpose, so it never completes.
  tx.done.catch(() => undefined);
  try {
    await tx.store.put({ key: PROBE_KEY, value: new Blob(['probe']) });
    return true;
  } catch {
    return false;
  } finally {
    try {
      tx.abort();
    } catch {
      // A refused put has ended the transaction already.
    }
  }
}

// A file's content as the store prepares it: for a binary file, the Blob and the bytes read from it
// (for the hash), so either can be stored.
export type Content = Pick<FileEntry, 'kind' | 'size' | 'sha256' | 'text' | 'blob'> & { bytes?: ArrayBuffer };

// The content as callers see it: a Blob, never the bytes.
export function asEntry(content: Content): Omit<Content, 'bytes'> {
  const entry = { ...content };
  delete entry.bytes;
  return entry;
}

// The content as it is kept: the Blob where the browser stores Blobs, else the bytes.
export function atRest(content: Content, blobs: boolean): Pick<StoredFileEntry, 'kind' | 'size' | 'sha256' | 'text' | 'blob'> {
  const entry = asEntry(content);
  return !blobs && entry.blob && content.bytes ? { ...entry, blob: content.bytes } : entry;
}

export function fromStored(stored: StoredFileEntry): FileEntry {
  const { blob, ...rest } = stored;
  if (blob instanceof ArrayBuffer) return { ...rest, blob: new Blob([blob]) };
  return blob ? { ...rest, blob } : rest;
}
