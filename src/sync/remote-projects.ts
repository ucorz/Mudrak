import type { NewFile, ProjectId, SyncRecord } from '../core/types';
import { classifyFile } from '../import/classify';
import { detectMainFile } from '../import/main-file';
import type { ProjectStore } from '../storage/project-store';
import type { SyncRecordStore } from '../storage/sync-records';
import type { DriveClient, DriveFile } from './drive-client';
import { FOLDER_MIME } from './drive-http';
import { readManifest } from './layout';
import { remotePaths } from './remote-paths';
import { folderKey, usablePath } from './sync-steps';

// A new device (spec §11.2): the projects in this Drive, found by tsRole=project, and Download,
// which makes one here with the same project and file ids, so it syncs as the same project.

export interface RemoteProject { projectId: ProjectId; name: string; folderId: string; onThisDevice: boolean }

export async function listRemoteProjects(drive: DriveClient, localIds: Set<ProjectId>): Promise<RemoteProject[]> {
  const byProject = new Map<ProjectId, DriveFile>();
  const folders = (await drive.findByAppProperty('tsRole', 'project')).filter(f => f.mimeType === FOLDER_MIME).sort((a, b) => a.id.localeCompare(b.id));
  for (const f of folders) {
    const id = f.appProperties?.tsProject;
    if (id && !byProject.has(id)) byProject.set(id, f);
  }
  return [...byProject].map(([projectId, f]) => ({ projectId, name: f.name, folderId: f.id, onThisDevice: localIds.has(projectId) }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.projectId.localeCompare(b.projectId));
}

// ignoreBOM keeps a byte-order mark, so the hash here matches what a pass would compute.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export async function downloadProject(p: RemoteProject, deps: { drive: DriveClient; store: ProjectStore; records: SyncRecordStore; hash(b: Uint8Array): Promise<string> }): Promise<ProjectId> {
  const { drive, store, records } = deps;
  if (await store.getProject(p.projectId)) throw new Error('This project is already on this device.');
  const manifest = await readManifest(drive, p.projectId);
  const listing = await drive.findByAppProperty('tsProject', p.projectId);
  const paths = remotePaths(listing, p.folderId);
  // One file per tsFile and per path (the lowest id wins, as in a pass); a name this device can't
  // use stays on Drive. A pass later brings a second file at a taken path in as a Drive copy.
  const usable = (f: DriveFile) => paths.has(f.id) && usablePath(paths.get(f.id)!);
  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();
  const remote = listing.filter(f => f.appProperties?.tsRole === 'file' && f.appProperties.tsFile && usable(f)).sort((a, b) => a.id.localeCompare(b.id)).filter(f => {
    const id = f.appProperties!.tsFile;
    const path = paths.get(f.id)!;
    if (seenIds.has(id) || seenPaths.has(path)) return false;
    seenIds.add(id);
    seenPaths.add(path);
    return true;
  });
  const files: NewFile[] = [];
  for (const f of remote) {
    const path = paths.get(f.id)!;
    const bytes = await drive.download(f.id);
    const id = f.appProperties!.tsFile;
    files.push(classifyFile(path, bytes) === 'text' ? { path, text: decoder.decode(bytes), id } : { path, blob: new Blob([bytes as Uint8Array<ArrayBuffer>]), id });
  }
  const folders = listing.filter(f => f.appProperties?.tsRole === 'folder' && usable(f));
  const filePaths = files.map(f => f.path);
  const mainFile = manifest?.mainFile && filePaths.includes(manifest.mainFile) ? manifest.mainFile : detectMainFile(filePaths) ?? '';
  // One atomic call, so a failed download leaves no half project behind.
  await store.createProject({ id: p.projectId, name: manifest?.name ?? p.name, origin: 'drive', mainFile, files, folders: folders.map(f => paths.get(f.id)!) });
  await store.updateProject(p.projectId, { sync: { enabled: true, driveFolderId: p.folderId } });
  const stored = new Map((await store.listFiles(p.projectId)).map(e => [e.id, e]));
  for (const f of remote) {
    const fileId = f.appProperties!.tsFile;
    const entry = stored.get(fileId);
    if (!entry) continue;
    const record: SyncRecord = { fileId, projectId: p.projectId, driveFileId: f.id, lastSyncedHash: entry.sha256, remoteRevision: f.headRevisionId, remoteModifiedTime: f.modifiedTime, remotePath: entry.path };
    await records.put(record);
  }
  for (const f of folders) await records.put({ fileId: folderKey(p.projectId, paths.get(f.id)!), projectId: p.projectId, driveFileId: f.id, remotePath: paths.get(f.id)! });
  return p.projectId;
}
