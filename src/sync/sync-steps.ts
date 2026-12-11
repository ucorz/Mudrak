import { SYNC } from '../core/constants';
import { basename, checkPath, dirname } from '../core/paths';
import type { FileEntry, FileId, ProjectId, SyncRecord } from '../core/types';
import { classifyFile } from '../import/classify';
import type { ProjectStore } from '../storage/project-store';
import { driveCopyName } from './conflict-names';
import { DriveHttpError, type DriveFile } from './drive-client';
import { backoffDelay, isRetryable } from './drive-http';
import { ensureFolderPath } from './layout';
import type { SyncDeps, SyncResult } from './sync-engine';

// The parts of one sync pass (spec §11.4), split from sync-engine.ts to keep files short. Each step
// writes its record right after its Drive call, so a pass cut short (an expired token, the network
// gone) leaves what it finished recorded and the next pass doesn't do it again.

export interface Pass {
  deps: SyncDeps; projectId: ProjectId; folderId: string; result: SyncResult;
  live: Map<FileId, FileEntry>;          // local files, not trashed
  records: Map<FileId, SyncRecord>;      // files only; folders keep theirs in `folders`
  folders: Map<string, SyncRecord>;      // folder path → its record (folderKey)
  remote: Map<FileId, DriveFile>;        // Drive files by tsFile
  paths: Map<string, string>;            // Drive id → path in the project
  known: Map<string, string>;            // Drive folder path → Drive id
  trashedRemote: Set<string>;            // Drive ids trashed in this pass
}

export const FOLDER_RECORD = 'folder:';
// A Drive name this device can store: the import's path rules, and no backslash, which the browser
// store refuses although checkPath allows it.
export const usablePath = (path: string) => checkPath(path) === null && !path.includes('\\');
// A folder's record key: the project is in it, because the sync store is keyed by this id alone.
export const folderKey = (projectId: ProjectId, path: string) => `${FOLDER_RECORD}${projectId}:${path}`;
export const folderOfKey = (projectId: ProjectId, key: string) => (key.startsWith(`${FOLDER_RECORD}${projectId}:`) ? key.slice(`${FOLDER_RECORD}${projectId}:`.length) : null);
const encoder = new TextEncoder();
// ignoreBOM keeps a byte-order mark in the text, so the bytes written back are the bytes pulled.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export async function bytesOf(store: ProjectStore, projectId: ProjectId, entry: FileEntry): Promise<Uint8Array> {
  const full = entry.text === undefined && !entry.blob ? await store.readFile(projectId, entry.path) : entry;
  if (full?.text !== undefined) return encoder.encode(full.text);
  return full?.blob ? new Uint8Array(await full.blob.arrayBuffer()) : new Uint8Array();
}

// Text or binary as an import would decide; a given id makes a new file with that id.
export async function writeFile(store: ProjectStore, projectId: ProjectId, path: string, bytes: Uint8Array, id?: FileId): Promise<FileEntry> {
  const text = classifyFile(path, bytes) === 'text' ? decoder.decode(bytes) : null;
  const blob = () => new Blob([bytes as Uint8Array<ArrayBuffer>]);
  if (id) return (await store.writeMany(projectId, [text === null ? { path, blob: blob(), id } : { path, text, id }]))[0];
  return text === null ? store.writeBinary(projectId, path, blob()) : store.writeText(projectId, path, text);
}

// `remotePath` is the path both sides agreed on at the last sync. Content steps keep it, so the path
// step can still tell which side moved; only a create (or a settled path) gives a new one.
export async function remember(p: Pass, fileId: FileId, hash: string, file: DriveFile, agreedPath?: string): Promise<void> {
  const remotePath = agreedPath ?? p.records.get(fileId)?.remotePath;
  const record: SyncRecord = { fileId, projectId: p.projectId, driveFileId: file.id, lastSyncedHash: hash, remoteRevision: file.headRevisionId, remoteModifiedTime: file.modifiedTime, ...(remotePath !== undefined ? { remotePath } : {}) };
  await p.deps.records.put(record);
  p.records.set(fileId, record);
}

export async function forget(p: Pass, fileId: FileId): Promise<void> {
  await p.deps.records.remove(fileId);
  p.records.delete(fileId);
}

// `<name> (Drive copy YYYY-MM-DD HHmm).<ext>` (driveCopyName), numbered when even that is taken.
export function driveCopyPath(path: string, at: number, taken: (path: string) => boolean): string {
  const first = driveCopyName(path, new Date(at));
  const close = first.lastIndexOf(')');
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? first : `${first.slice(0, close)} ${n}${first.slice(close)}`;
    if (!taken(candidate)) return candidate;
  }
}

// Creating again after a failed create could make a second file, because the failed one may have
// been made; so each retry first looks the file up by tsFile. The pass's listing was the first look.
export async function createRemote(p: Pass, entry: FileEntry, bytes: Uint8Array): Promise<DriveFile> {
  const { drive } = p.deps;
  const parentId = await ensureFolderPath(drive, p.folderId, p.projectId, dirname(entry.path), p.known);
  for (let attempt = 0; ; attempt += 1) {
    if (attempt > 0) {
      const found = (await drive.findByAppProperty('tsFile', entry.id)).filter(f => f.appProperties?.tsProject === p.projectId);
      if (found.length > 0) return found[0];
    }
    try {
      return await drive.createFile({
        name: basename(entry.path), parentId, bytes, appProperties: { tsRole: 'file', tsProject: p.projectId, tsFile: entry.id },
        ...(entry.kind === 'text' ? { mimeType: 'text/plain' } : {}),
      });
    } catch (err) {
      if (!(err instanceof DriveHttpError) || !isRetryable(err.status, err.reason) || attempt + 1 >= SYNC.retryAttempts) throw err;
      await p.deps.sleep(backoffDelay(attempt, p.deps.random));
    }
  }
}

export async function moveRemote(p: Pass, file: DriveFile, to: string): Promise<void> {
  const parentId = await ensureFolderPath(p.deps.drive, p.folderId, p.projectId, dirname(to), p.known);
  const from = file.parents?.[0];
  const move = from && from !== parentId ? { addParents: parentId, removeParents: from } : {};
  const moved = await p.deps.drive.updateMeta(file.id, { name: basename(to), ...move });
  p.paths.set(moved.id, to);
}

async function agree(p: Pass, fileId: FileId, path: string): Promise<void> {
  const record = p.records.get(fileId);
  if (!record || record.remotePath === path) return;
  record.remotePath = path;
  await p.deps.records.put(record);
}

// A name a swap parks a file under for a moment. A pass that stops there leaves it; the next pass
// sees it as unmoved here, so Drive's name still wins.
const parking = (path: string, fileId: FileId) => `${dirname(path) ? `${dirname(path)}/` : ''}.mudrak-move-${fileId}`;
const isParked = (path: string, fileId: FileId) => basename(path) === `.mudrak-move-${fileId}`;

// Renames and moves, matched by tsFile (spec §11.4). The record's remotePath tells which side moved;
// when both did, this device's path wins and the file is listed in bothRenamed. Moves here happen
// in an order that frees each target first; names that swap go through a parking name.
export async function applyPaths(p: Pass, skip: Set<FileId>): Promise<void> {
  const here: { fileId: FileId; to: string }[] = [];
  for (const [fileId, entry] of p.live) {
    const file = p.remote.get(fileId);
    const before = p.records.get(fileId)?.remotePath;
    if (!file || !p.records.has(fileId) || skip.has(fileId)) continue;
    const there = p.paths.get(file.id) ?? entry.path;
    if (entry.path === there) await agree(p, fileId, there);
    else if (before !== undefined && (entry.path === before || isParked(entry.path, fileId))) here.push({ fileId, to: there });
    else await keepLocalName(p, fileId, before !== undefined && there !== before);
  }
  const owner = () => new Map([...p.live.values()].map(e => [e.path, e.id]));
  for (let pending = here; pending.length > 0;) {
    const owners = owner();
    const ready = pending.find(m => !owners.has(m.to));
    const swap = ready ? undefined : pending.find(m => pending.some(o => o.fileId === owners.get(m.to)));
    if (ready) {
      pending = pending.filter(m => m !== ready);
      if (await renameHere(p, ready.fileId, ready.to)) p.result.moved += 1;
      else await keepLocalName(p, ready.fileId, false);
    } else if (swap) {
      const blocker = owners.get(swap.to)!;
      if (!(await renameHere(p, blocker, parking(swap.to, blocker)))) pending = pending.filter(m => m.fileId !== blocker);
    } else {
      // Blocked by files that stay: this device's names are kept, and Drive follows them.
      for (const m of pending) await keepLocalName(p, m.fileId, false);
      pending = [];
    }
  }
}

async function renameHere(p: Pass, fileId: FileId, to: string): Promise<boolean> {
  const entry = p.live.get(fileId)!;
  try {
    await p.deps.store.renamePath(p.projectId, entry.path, to);
  } catch {
    return false;   // a name this device can't use (taken by a folder, say)
  }
  p.live.set(fileId, { ...entry, path: to });
  if (!isParked(to, fileId)) await agree(p, fileId, to);
  return true;
}

async function keepLocalName(p: Pass, fileId: FileId, both: boolean): Promise<void> {
  const path = p.live.get(fileId)!.path;
  await moveRemote(p, p.remote.get(fileId)!, path);
  await agree(p, fileId, path);
  if (both) p.result.bothRenamed.push(path);
  p.result.moved += 1;
}
