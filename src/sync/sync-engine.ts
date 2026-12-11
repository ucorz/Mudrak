import { buildManifest } from '../core/manifest';
import type { FileEntry, FileId, HistoryEntry, ProjectId, SyncRecord } from '../core/types';
import type { ProjectStore } from '../storage/project-store';
import type { SyncRecordStore } from '../storage/sync-records';
import { decide, type LocalSide, type RemoteSide, type SyncAction, type SyncBase } from './decide';
import type { DriveClient, DriveFile } from './drive-client';
import { ensureLayout, ensureProjectFolder, writeManifest } from './layout';
import { remotePaths } from './remote-paths';
import { syncFolders } from './sync-folders';
import { applyPaths, bytesOf, createRemote, driveCopyPath, FOLDER_RECORD, folderOfKey, forget, moveRemote, type Pass, remember, usablePath, writeFile } from './sync-steps';

// One sync pass for one project (spec §11.4): every file is decided three ways (decide.ts) between
// this device, Drive and what the last pass saw, then pushed, pulled, created, trashed or left as a
// conflict. Conflicts change nothing on either side until they are resolved (M5-T07). Files arrive
// from Drive only after this pass's deletes and moves, so the names those free are free. The
// manifest is written last, so a pass that stops part-way leaves none newer than its files.

export interface SyncConflict { fileId: FileId; path: string; kind: 'content' | 'deleted-here' | 'deleted-other' }
export interface SyncResult { pushed: number; pulled: number; createdRemote: number; createdLocal: number; trashedRemote: number; trashedLocal: number; moved: number; conflicts: SyncConflict[]; bothRenamed: string[] }
export interface SyncDeps {
  store: ProjectStore; records: SyncRecordStore; drive: DriveClient;
  saveHistory(e: Omit<HistoryEntry, 'id' | 'createdAt'>): Promise<void>;
  markSafeCopy(projectId: ProjectId): Promise<void>;
  hash(data: Uint8Array | string): Promise<string>;
  now(): number; sleep(ms: number): Promise<void>; random(): number;
}
export interface SyncEngine { syncProject(projectId: ProjectId): Promise<SyncResult> }

const CONFLICTS: Partial<Record<SyncAction, SyncConflict['kind']>> = {
  'conflict-content': 'content', 'conflict-deleted-here': 'deleted-here', 'conflict-deleted-remote': 'deleted-other',
};
const lowestId = (a: DriveFile, b: DriveFile) => (a.id < b.id ? -1 : 1);
const baseOf = (r: SyncRecord | undefined): SyncBase | undefined =>
  r?.lastSyncedHash !== undefined && r.remoteRevision !== undefined ? { lastSyncedHash: r.lastSyncedHash, remoteRevision: r.remoteRevision } : undefined;

// The file as stored right now: keystrokes saved during the pass make it differ from the listing.
async function unchanged(p: Pass, entry: FileEntry): Promise<boolean> {
  return (await p.deps.store.readFile(p.projectId, entry.path))?.sha256 === entry.sha256;
}

async function act(p: Pass, fileId: FileId, action: SyncAction): Promise<SyncAction> {
  const { deps, result } = p;
  const entry = p.live.get(fileId);
  const file = p.remote.get(fileId);
  const record = p.records.get(fileId);
  const path = entry?.path ?? (file ? p.paths.get(file.id) : undefined) ?? record?.remotePath ?? fileId;
  const kind = CONFLICTS[action];
  if (kind) {
    result.conflicts.push({ fileId, path, kind });
    return action;
  }
  if (action === 'push' && entry && file) {
    await remember(p, fileId, entry.sha256, await deps.drive.updateContent(file.id, await bytesOf(deps.store, p.projectId, entry)));
    result.pushed += 1;
  } else if (action === 'pull' && entry && file) {
    // Downloaded first, so the check for typing in meanwhile comes right before the write.
    const bytes = await deps.drive.download(file.id);
    if (!(await unchanged(p, entry))) return act(p, fileId, 'conflict-content');
    await deps.saveHistory({ projectId: p.projectId, fileId, path, reason: 'before-sync-overwrite', sha256: entry.sha256, ...(entry.text !== undefined ? { text: entry.text } : { blob: entry.blob }) });
    const written = await writeFile(deps.store, p.projectId, path, bytes);
    p.live.set(fileId, written);
    await remember(p, fileId, written.sha256, file);
    result.pulled += 1;
  } else if (action === 'adopt' && entry && file) {
    await remember(p, fileId, entry.sha256, file);
  } else if (action === 'compare-content' && entry && file) {
    // Drive gave no checksum: hash its bytes and decide again with them.
    const sha256 = await deps.hash(await deps.drive.download(file.id));
    const again = decide(baseOf(record), { state: 'present', hash: entry.sha256 }, { state: 'present', revision: file.headRevisionId, sha256 });
    return again === 'compare-content' ? action : act(p, fileId, again);
  } else if (action === 'create-remote' && entry) {
    const created = await createRemote(p, entry, await bytesOf(deps.store, p.projectId, entry));
    p.remote.set(fileId, created);
    p.paths.set(created.id, entry.path);
    await remember(p, fileId, entry.sha256, created, entry.path);
    result.createdRemote += 1;
  } else if (action === 'create-local' && file) {
    // A Drive name this device can't use stays on Drive; the file comes once it is renamed there.
    if (!usablePath(path)) return action;
    // A path this device uses for another file, even one saved during the pass, gets a "Drive copy" name.
    const occupant = await deps.store.readFile(p.projectId, path);
    if (occupant) p.live.set(occupant.id, occupant);
    const taken = (at: string) => [...p.live.values()].some(e => e.path === at);
    const target = taken(path) ? driveCopyPath(path, deps.now(), taken) : path;
    const written = await writeFile(deps.store, p.projectId, target, await deps.drive.download(file.id), fileId);
    p.live.set(fileId, written);
    // Drive takes the same name, so the two devices don't keep two files under one.
    if (target !== path) await moveRemote(p, file, target);
    await remember(p, fileId, written.sha256, file, target);
    result.createdLocal += 1;
  } else if (action === 'trash-remote' && file) {
    await deps.drive.updateMeta(file.id, { trashed: true });
    p.trashedRemote.add(file.id);
    await forget(p, fileId);
    result.trashedRemote += 1;
  } else if (action === 'trash-local' && entry) {
    if (!(await unchanged(p, entry))) return act(p, fileId, 'conflict-deleted-remote');
    await deps.store.trashPath(p.projectId, entry.path);
    p.live.delete(fileId);
    await forget(p, fileId);
    result.trashedLocal += 1;
  } else if (action === 'drop-record') {
    await forget(p, fileId);
  }
  return action;
}

export function createSyncEngine(deps: SyncDeps): SyncEngine {
  return {
    async syncProject(projectId) {
      const { store, drive } = deps;
      const project = await store.getProject(projectId);
      if (!project) throw new Error('No such project');
      const layout = await ensureLayout(drive);
      const folder = await ensureProjectFolder(drive, layout, project);
      let stored = await deps.records.list(projectId);
      if (project.sync.driveFolderId !== folder.id) {
        // Another Drive folder (a new one, another account, another Client ID): what the old records
        // say was synced isn't there, so every file starts again as new on both sides.
        for (const r of stored) await deps.records.remove(r.fileId);
        stored = [];
        await store.updateProject(projectId, { sync: { ...project.sync, driveFolderId: folder.id } });
      }

      const listing = (await drive.findByAppProperty('tsProject', projectId)).sort(lowestId);
      const paths = remotePaths(listing, folder.id);
      const remote = new Map<FileId, DriveFile>();
      for (const f of listing) {
        const tsFile = f.appProperties?.tsFile;
        if (f.appProperties?.tsRole === 'file' && tsFile && !remote.has(tsFile)) remote.set(tsFile, f);
      }
      const known = new Map(listing.filter(f => f.appProperties?.tsRole === 'folder' && paths.has(f.id)).map(f => [paths.get(f.id)!, f.id]));
      const live = new Map<FileId, FileEntry>((await store.listFiles(projectId)).map(f => [f.id, f]));
      const trashed = new Set((await store.listTrashedFiles(projectId)).map(f => f.id));
      const records = new Map(stored.filter(r => !r.fileId.startsWith(FOLDER_RECORD)).map(r => [r.fileId, r]));
      const folders = new Map<string, SyncRecord>();
      for (const r of stored) {
        const dir = folderOfKey(projectId, r.fileId);
        if (dir !== null) folders.set(dir, r);
      }
      // A store that lists nothing although files were synced (a folder that can't be read) would
      // delete them all on Drive: refuse instead. Files deleted here sit in Trash.
      if (live.size === 0 && [...records.keys()].some(id => !trashed.has(id))) throw new Error("Couldn't read this project's files, so nothing was synced.");
      // A live folder's file that is neither listed nor in Trash may just be unreadable: wait.
      const unsure = (id: FileId) => project.storage === 'folder' && !live.has(id) && !trashed.has(id) && records.has(id);

      const result: SyncResult = { pushed: 0, pulled: 0, createdRemote: 0, createdLocal: 0, trashedRemote: 0, trashedLocal: 0, moved: 0, conflicts: [], bothRenamed: [] };
      const p: Pass = { deps, projectId, folderId: folder.id, result, live, records, folders, remote, paths, known, trashedRemote: new Set() };
      const conflicted = new Set<FileId>();
      const arriving: FileId[] = [];
      for (const fileId of [...new Set<FileId>([...live.keys(), ...records.keys(), ...remote.keys()])].sort()) {
        if (unsure(fileId)) continue;
        const entry = live.get(fileId);
        const file = remote.get(fileId);
        const local: LocalSide = entry ? { state: 'present', hash: entry.sha256 } : records.has(fileId) ? { state: 'deleted' } : { state: 'absent' };
        const side: RemoteSide = file ? { state: 'present', revision: file.headRevisionId, sha256: file.sha256Checksum } : { state: 'absent' };
        const action = decide(baseOf(records.get(fileId)), local, side);
        if (action === 'create-local') arriving.push(fileId);
        else if (CONFLICTS[await act(p, fileId, action)]) conflicted.add(fileId);
      }
      await applyPaths(p, conflicted);
      for (const fileId of arriving) await act(p, fileId, 'create-local');
      await syncFolders(p, await store.listFolders(projectId));

      const manifest = listing.find(f => f.appProperties?.tsRole === 'manifest');
      const latest = (await store.getProject(projectId)) ?? project;
      await writeManifest(drive, folder.id, buildManifest(latest, await store.listFiles(projectId), __APP_VERSION__), manifest);
      await store.updateProject(projectId, { sync: { ...latest.sync, driveFolderId: folder.id, lastSyncAt: deps.now() } });
      // A copy with an unresolved conflict isn't a safe copy of this device's work.
      if (result.conflicts.length === 0) await deps.markSafeCopy(projectId);
      return result;
    },
  };
}
