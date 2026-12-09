import { LIMITS } from '../core/constants';
import type { ZipClient } from './zip-client';
import type { ZipVerdict } from './zip-guard';

// Step 1 of an import (spec §7.2): entries as { path, size, read() }. Nothing is read here, so the
// plan can turn entries down by path and size before any byte is loaded.

export interface ImportEntry { path: string; size: number; read(): Promise<Uint8Array> }

const fromFile = (path: string, file: File): ImportEntry => ({
  path, size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()),
});

// A folder chosen with <input webkitdirectory> gives each file its path inside the folder.
export function collectFromFiles(files: ArrayLike<File>): ImportEntry[] {
  return Array.from(files, file => fromFile(file.webkitRelativePath || file.name, file));
}

// A directory reader hands out its entries a batch at a time (at most 100 in Chromium) and returns
// an empty batch at the end.
async function readAll(dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = dir.createReader();
  const all: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (batch.length === 0) return all;
    all.push(...batch);
  }
}

async function walk(entry: FileSystemEntry, out: ImportEntry[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    out.push(fromFile(entry.fullPath.replace(/^\/+/, ''), file));
  } else if (entry.isDirectory) {
    for (const child of await readAll(entry as FileSystemDirectoryEntry)) await walk(child, out);
  }
}

// Dropped files and folders. A DataTransfer stops answering once the drop handler returns, so every
// item is taken here, before the first await. Entries are used to walk folders; a dropped file is
// read through getAsFile(), because WebKit can give a file with nothing on disk behind it (made in
// script, or dragged from another page) an entry whose file() fails.
export async function collectFromDataTransfer(dt: DataTransfer): Promise<ImportEntry[]> {
  const taken: ({ entry: FileSystemEntry } | { file: File })[] = [];
  for (let i = 0; i < dt.items.length; i++) {
    const item = dt.items[i];
    if (item.kind !== 'file') continue;
    const entry = item.webkitGetAsEntry();
    const file = entry?.isDirectory ? null : item.getAsFile();
    if (file) taken.push({ file });
    else if (entry) taken.push({ entry });
  }
  const out: ImportEntry[] = [];
  for (const item of taken) {
    if ('entry' in item) await walk(item.entry, out);
    else out.push(fromFile(item.file.name, item.file));
  }
  return out;
}

// The zip worker has already turned the archive down or extracted it within the zip limits.
export async function collectFromZip(zip: ArrayBuffer, client: ZipClient): Promise<{ entries: ImportEntry[]; verdict: ZipVerdict }> {
  const { verdict, files } = await client.extract(zip);
  return { verdict, entries: files.map(f => ({ path: f.path, size: f.bytes.byteLength, read: async () => f.bytes })) };
}

// A zip file larger than everything an import may hold is turned down before it is read, so a huge
// file is never loaded into memory and copied to the worker (review M2-R).
export async function collectFromZipFile(file: Pick<Blob, 'size' | 'arrayBuffer'>, client: ZipClient): Promise<{ entries: ImportEntry[]; verdict: ZipVerdict }> {
  if (file.size > LIMITS.zipMaxTotalBytes) {
    const mb = (bytes: number) => `${Math.ceil(bytes / (1024 * 1024))} MB`;
    return { entries: [], verdict: { ok: false, reason: 'too-large', detail: `The zip is ${mb(file.size)}; at most ${mb(LIMITS.zipMaxTotalBytes)}` } };
  }
  return collectFromZip(await file.arrayBuffer(), client);
}
