import { BACKUP } from '../core/constants';
import { buildManifest, type TypstManifest } from '../core/manifest';
import { slugify } from '../core/slug';
import type { Project, ProjectId } from '../core/types';
import type { ImportEntry } from '../import/collect';
import { planImport } from '../import/plan';
import { runImport } from '../import/run';
import type { ZipClient } from '../import/zip-client';
import type { ProjectStore } from '../storage/project-store';
import { backupFileName, type BackupJson, backupsToTrash, restoredName, verifyBackup } from './backup-format';
import { DriveAuthError, type DriveFile } from './drive-client';
import type { DriveClient } from './drive-client';
import { ensureLayout } from './layout';
import { bytesOf } from './sync-steps';

// Snapshot backups (spec §11.5): a zip of a project, or of every project, with backup.json listing
// each file's path, size and SHA-256. Each project in it also carries its .typst-manifest.json (at
// the root, or under its folder in an all-projects backup), which tells a restore where the projects
// are and what they were called. A restore checks every hash first and always makes new projects.

export class BackupCorruptError extends Error {
  override name = 'BackupCorruptError';
  constructor(readonly path: string) {
    super(`Damaged backup: ${path}`);
  }
}

export interface Backups {
  build(projectId: ProjectId | 'all'): Promise<{ name: string; bytes: Uint8Array }>;   // zip with backup.json; works without Drive
  upload(projectId: ProjectId | 'all', zip: { name: string; bytes: Uint8Array }): Promise<DriveFile>;   // into Backups/<slug>/ or Backups/_all/
  list(projectId: ProjectId | 'all'): Promise<DriveFile[]>;   // newest first
  restoreBytes(bytes: Uint8Array): Promise<ProjectId[]>;       // verify, then import as new projects
  remove(fileId: string): Promise<void>;                        // trash in Drive
  applyRetention(projectId: ProjectId | 'all'): Promise<number>;   // only after the user confirmed it once
}
export interface BackupDeps {
  drive: DriveClient | null; store: ProjectStore; zip: ZipClient; hash(b: Uint8Array): Promise<string>; now(): number;
  appVersion: string; typstVersion: string; retentionConfirmed(): boolean; markSafeCopy(projectId: ProjectId): Promise<void>;
}

const MANIFEST = '.typst-manifest.json';
const encoder = new TextEncoder();
const keyOf = (projectId: ProjectId | 'all') => (projectId === 'all' ? '_all' : projectId);
const newestFirst = (a: DriveFile, b: DriveFile) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '') || b.name.localeCompare(a.name);

function parseManifest(bytes: Uint8Array | undefined): TypstManifest | null {
  try {
    return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as TypstManifest) : null;
  } catch {
    return null;
  }
}

export function createBackups(deps: BackupDeps): Backups {
  const { store } = deps;
  const drive = () => {
    if (!deps.drive) throw new DriveAuthError('Not connected to Google Drive');
    return deps.drive;
  };
  const projectsOf = async (projectId: ProjectId | 'all'): Promise<Project[]> => {
    if (projectId === 'all') return store.listProjects();
    const project = await store.getProject(projectId);
    return project ? [project] : [];
  };

  async function restoreProject(files: Map<string, Uint8Array>, prefix: string, fallbackName: string): Promise<ProjectId> {
    const manifest = parseManifest(files.get(`${prefix}${MANIFEST}`));
    const entries: ImportEntry[] = [...files].filter(([path]) => path.startsWith(prefix) && path !== `${prefix}${MANIFEST}`)
      .map(([path, bytes]) => ({ path: path.slice(prefix.length), size: bytes.length, read: async () => bytes }));
    const report = await runImport(planImport(entries), { kind: 'new', name: restoredName(manifest?.name ?? fallbackName, new Date(deps.now())) }, { store });
    if (manifest?.mainFile && entries.some(e => e.path === manifest.mainFile)) await store.updateProject(report.projectId, { mainFile: manifest.mainFile });
    return report.projectId;
  }

  const api: Backups = {
    async build(projectId) {
      const files: { path: string; bytes: Uint8Array }[] = [];
      const listed: BackupJson['files'] = [];
      const used = new Set<string>();
      for (const project of await projectsOf(projectId)) {
        let prefix = '';
        if (projectId === 'all') {
          const slug = slugify(project.name);
          let folder = slug;
          for (let n = 2; used.has(folder); n += 1) folder = `${slug}-${n}`;
          used.add(folder);
          prefix = `${folder}/`;
        }
        const entries = await store.listFiles(project.id);
        for (const entry of entries) {
          files.push({ path: prefix + entry.path, bytes: await bytesOf(store, project.id, entry) });
          listed.push({ path: prefix + entry.path, sha256: entry.sha256, size: entry.size });
        }
        const manifest = encoder.encode(`${JSON.stringify(buildManifest(project, entries, deps.appVersion), null, 2)}\n`);
        files.push({ path: prefix + MANIFEST, bytes: manifest });
        listed.push({ path: prefix + MANIFEST, sha256: await deps.hash(manifest), size: manifest.length });
      }
      const at = new Date(deps.now());
      const json: BackupJson = { app: 'Mudrak', appVersion: deps.appVersion, typstVersion: deps.typstVersion, createdAt: at.toISOString(), files: listed };
      files.push({ path: 'backup.json', bytes: encoder.encode(`${JSON.stringify(json, null, 2)}\n`) });
      const slug = projectId === 'all' ? 'all' : slugify((await store.getProject(projectId))?.name ?? 'project');
      return { name: backupFileName(slug, at), bytes: await deps.zip.create(files) };
    },
    async upload(projectId, zip) {
      const d = drive();
      const layout = await ensureLayout(d);
      const key = keyOf(projectId);
      const folders = (await d.findByAppProperty('tsRole', 'backup-folder')).filter(f => f.appProperties?.tsProject === key).sort((a, b) => a.id.localeCompare(b.id));
      const name = projectId === 'all' ? '_all' : slugify((await store.getProject(projectId))?.name ?? 'project');
      const folder = folders[0] ?? await d.createFolder(name, layout.backupsId, { tsRole: 'backup-folder', tsProject: key });
      const file = await d.createFile({ name: zip.name, parentId: folder.id, appProperties: { tsRole: 'backup', tsProject: key }, bytes: zip.bytes, mimeType: 'application/zip' });
      for (const project of await projectsOf(projectId)) await deps.markSafeCopy(project.id);
      return file;
    },
    async list(projectId) {
      return (await drive().findByAppProperty('tsRole', 'backup')).filter(f => f.appProperties?.tsProject === keyOf(projectId)).sort(newestFirst);
    },
    async restoreBytes(bytes) {
      const opened = await deps.zip.extract(bytes.slice().buffer).catch(() => null);
      if (!opened?.verdict.ok) throw new BackupCorruptError('');   // not a zip at all: the caller names the backup itself
      const checked = await verifyBackup(opened.files, deps.hash);
      if (!checked.ok) throw new BackupCorruptError(checked.path ?? 'backup.json');
      const all = new Map(opened.files.map(f => [f.path, f.bytes]));
      // Only what backup.json lists, each file checked above, is restored.
      const files = new Map(checked.json.files.map(f => [f.path, all.get(f.path)!]));
      if (files.has(MANIFEST) || ![...files.keys()].some(path => path.endsWith(`/${MANIFEST}`))) return [await restoreProject(files, '', 'Backup')];
      const tops = [...files.keys()].filter(path => path.split('/').length === 2 && path.endsWith(`/${MANIFEST}`)).map(path => path.split('/')[0]);
      const ids: ProjectId[] = [];
      for (const top of tops) ids.push(await restoreProject(files, `${top}/`, top));
      return ids;
    },
    async remove(fileId) {
      await drive().updateMeta(fileId, { trashed: true });
    },
    async applyRetention(projectId) {
      if (!deps.retentionConfirmed()) return 0;
      const old = backupsToTrash((await api.list(projectId)).map(f => ({ id: f.id, createdTime: f.modifiedTime ?? '' })), BACKUP.retention);
      for (const id of old) await api.remove(id);
      return old.length;
    },
  };
  return api;
}
