import { dirname } from '../core/paths';
import type { SyncRecord } from '../core/types';
import { ensureFolderPath } from './layout';
import { folderKey, type Pass, usablePath } from './sync-steps';

// Folders, three ways like files (spec §11.4), so an empty folder neither bounces between devices nor
// vanishes: a record says the folder was on both sides at the last pass. Here and not on Drive: new
// here (make it there) or deleted on Drive (delete it here, if nothing of this device's is in it).
// On Drive and not here: new there (make it here) or deleted here (to Drive's bin, if no live Drive
// file is in it, such as one in an unresolved conflict).

const under = (path: string, dir: string) => path.startsWith(`${dir}/`);

export async function syncFolders(p: Pass, localFolders: string[]): Promise<void> {
  const { drive, store } = p.deps;
  const here = new Set<string>();
  const add = (dir: string) => { for (let d = dir; d !== ''; d = dirname(d)) here.add(d); };
  localFolders.forEach(add);
  const files = [...p.live.values()].map(e => e.path);
  files.forEach(path => add(dirname(path)));
  const remember = async (dir: string, driveId: string) => {
    const record: SyncRecord = { fileId: folderKey(p.projectId, dir), projectId: p.projectId, driveFileId: driveId, remotePath: dir };
    await p.deps.records.put(record);
    p.folders.set(dir, record);
  };
  const forget = async (dir: string) => {
    await p.deps.records.remove(folderKey(p.projectId, dir));
    p.folders.delete(dir);
  };

  // On Drive, not here.
  const liveRemote = [...p.remote.values()].filter(f => !p.trashedRemote.has(f.id)).map(f => p.paths.get(f.id) ?? '');
  const goneHere = [...p.known.keys()].filter(dir => !here.has(dir) && p.folders.has(dir));
  for (const [dir, id] of [...p.known.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    // A Drive name this device can't use (a backslash, say) stays on Drive, untouched.
    if (here.has(dir) || !usablePath(dir)) continue;
    if (!p.folders.has(dir)) {
      await store.createFolder(p.projectId, dir);
      add(dir);
      await remember(dir, id);
    } else if (!liveRemote.some(path => under(path, dir)) && !goneHere.some(parent => under(dir, parent))) {
      await drive.updateMeta(id, { trashed: true });   // its parent's trip to the bin would take it along
      await forget(dir);
      p.known.delete(dir);
    } else if (goneHere.some(parent => under(dir, parent))) {
      await forget(dir);
      p.known.delete(dir);
    }
  }

  // Here, not on Drive.
  for (const dir of [...here].sort()) {
    const id = p.known.get(dir);
    if (id) {
      if (!p.folders.has(dir)) await remember(dir, id);
      continue;
    }
    const used = files.some(path => under(path, dir));
    if (p.folders.has(dir) && !used) {
      await store.trashPath(p.projectId, dir).catch(() => undefined);   // a parent's trip to Trash may have taken it
      await forget(dir);
    } else {
      await remember(dir, await ensureFolderPath(drive, p.folderId, p.projectId, dir, p.known));
    }
  }
  for (const dir of p.folders.keys()) if (!here.has(dir) && !p.known.has(dir)) await forget(dir);
}
