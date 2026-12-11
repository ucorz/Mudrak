export interface SyncBase { lastSyncedHash: string; remoteRevision: string }   // from SyncRecord; undefined = no record
export interface LocalSide { state: 'present' | 'deleted' | 'absent'; hash?: string }   // deleted: a record exists but the local file is trashed or gone
export interface RemoteSide { state: 'present' | 'trashed' | 'absent'; revision?: string; sha256?: string }
export type SyncAction =
  | 'none' | 'push' | 'pull' | 'adopt' | 'compare-content'
  | 'create-remote' | 'create-local' | 'trash-remote' | 'trash-local' | 'drop-record'
  | 'conflict-content' | 'conflict-deleted-here' | 'conflict-deleted-remote';

// Both sides hold a file and both may have changed: Drive's checksum settles it
// without a download when it is there. A local file with no hash can't be
// compared either, so it goes the same way as a missing checksum.
function compareContent(local: LocalSide, remote: RemoteSide): SyncAction {
  if (local.hash === undefined || remote.sha256 === undefined) return 'compare-content';
  return local.hash.toLowerCase() === remote.sha256.toLowerCase() ? 'adopt' : 'conflict-content';
}

export function decide(base: SyncBase | undefined, local: LocalSide, remote: RemoteSide): SyncAction {
  // Without a record, nothing was ever synced, so nothing can have been deleted:
  // 'deleted' means the same as 'absent' here.
  const localHere = local.state === 'present';
  const remoteHere = remote.state === 'present';
  if (!base) {
    if (localHere && remoteHere) return compareContent(local, remote);
    if (localHere) return 'create-remote';
    return remoteHere ? 'create-local' : 'none';
  }
  const localChanged = local.hash !== base.lastSyncedHash;
  const remoteChanged = remote.revision !== base.remoteRevision;
  if (!localHere) {
    if (!remoteHere) return 'drop-record';
    return remoteChanged ? 'conflict-deleted-here' : 'trash-remote';
  }
  if (!remoteHere) return localChanged ? 'conflict-deleted-remote' : 'trash-local';
  if (!localChanged) return remoteChanged ? 'pull' : 'none';
  return remoteChanged ? compareContent(local, remote) : 'push';
}
