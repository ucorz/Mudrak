import { dirname, basename } from '../core/paths';
import type { FileEntry, ProjectId, SyncRecord } from '../core/types';
import type { DriveFile } from './drive-client';
import { ensureFolderPath, ensureLayout, ensureProjectFolder } from './layout';
import { bytesOf, driveCopyPath, writeFile } from './sync-steps';
import type { SyncConflict, SyncDeps } from './sync-engine';

// The user's answer to one conflict (spec §11.4, M5-T07). Same names as the conflict dialog's
// choices (src/app/dialogs/conflicts.ts), declared here because src/sync holds no DOM code.
export type ConflictChoice = 'keep-local' | 'keep-other' | 'keep-both';

// What each choice does, by kind (the card's table). Keep both means: for a content conflict, Drive's
// version saved here under a "Drive copy" name and this device's pushed; for a deletion, the version
// that still exists is kept (the branches below fall through to it). The record then matches both
// sides, so the next pass has nothing to do.
export async function resolveConflict(c: SyncConflict, choice: ConflictChoice, deps: SyncDeps & { projectId: ProjectId }): Promise<void> {
  const { store, drive, records, projectId } = deps;
  const live = (await store.listFiles(projectId)).find(f => f.id === c.fileId);
  const remote = (await drive.findByAppProperty('tsFile', c.fileId)).find(f => f.appProperties?.tsProject === projectId);
  const record = await records.get(c.fileId);
  const remember = (file: DriveFile, hash: string, remotePath = record?.remotePath ?? c.path) => records.put({
    ...record, fileId: c.fileId, projectId, driveFileId: file.id, lastSyncedHash: hash, remoteRevision: file.headRevisionId, remoteModifiedTime: file.modifiedTime, remotePath,
  } satisfies SyncRecord);
  const changed = () => new Error('This file changed again. Sync again to see it.');

  if (c.kind === 'content') {
    if (!live || !remote) throw changed();
    if (choice === 'keep-other') {
      await deps.saveHistory(historyOf(live, projectId));
      const written = await writeFile(store, projectId, live.path, await drive.download(remote.id));
      return remember(remote, written.sha256);
    }
    if (choice === 'keep-both') {
      // An earlier Drive copy from the same minute keeps its name; this one is numbered.
      const used = new Set((await store.listFiles(projectId)).map(f => f.path));
      await writeFile(store, projectId, driveCopyPath(live.path, deps.now(), path => used.has(path)), await drive.download(remote.id));
    }
    return remember(await drive.updateContent(remote.id, await bytesOf(store, projectId, live)), live.sha256);
  }
  if (c.kind === 'deleted-here') {
    if (!remote) throw changed();
    if (choice === 'keep-local') {
      await drive.updateMeta(remote.id, { trashed: true });
      return records.remove(c.fileId);
    }
    const trashed = (await store.listTrashedFiles(projectId)).find(f => f.id === c.fileId);
    const path = trashed ? await store.restorePath(projectId, c.fileId) : c.path;
    const written = await writeFile(store, projectId, path, await drive.download(remote.id), trashed ? undefined : c.fileId);
    return remember(remote, written.sha256);
  }
  if (!live) throw changed();
  if (choice === 'keep-other') {
    await store.trashPath(projectId, live.path);
    return records.remove(c.fileId);
  }
  const project = await store.getProject(projectId);
  const folderId = project?.sync.driveFolderId ?? (await ensureProjectFolder(drive, await ensureLayout(drive), project!)).id;
  const parentId = await ensureFolderPath(drive, folderId, projectId, dirname(live.path), new Map());
  const created = await drive.createFile({ name: basename(live.path), parentId, bytes: await bytesOf(store, projectId, live), appProperties: { tsRole: 'file', tsProject: projectId, tsFile: c.fileId } });
  return remember(created, live.sha256, live.path);
}

const historyOf = (entry: FileEntry, projectId: ProjectId) => ({
  projectId, fileId: entry.id, path: entry.path, reason: 'before-conflict' as const, sha256: entry.sha256,
  ...(entry.text !== undefined ? { text: entry.text } : { blob: entry.blob }),
});
