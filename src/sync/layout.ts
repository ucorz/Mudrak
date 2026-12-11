import type { TypstManifest } from '../core/manifest';
import type { Project, ProjectId } from '../core/types';
import type { DriveClient, DriveFile } from './drive-client';
import { FOLDER_MIME } from './drive-http';

// Mudrak's folders in the user's Drive (spec §11.2). Every folder and file is found by its
// appProperties (ids only, never paths), so renaming or moving one in Drive doesn't lose it. Where
// two match (two devices that created one at the same time), the lowest id wins on every device.

export interface DriveLayout { rootId: string; projectsId: string; backupsId: string }

const MANIFEST_NAME = '.typst-manifest.json';
const byId = (a: DriveFile, b: DriveFile) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const first = (files: DriveFile[]) => [...files].sort(byId)[0];
const isFolder = (f: DriveFile) => f.mimeType === FOLDER_MIME;

// A folder with this role, preferring one inside `parentId`, or a new one there.
async function ensureRoleFolder(drive: DriveClient, role: string, name: string, parentId: string | null): Promise<string> {
  const found = (await drive.findByAppProperty('tsRole', role)).filter(isFolder);
  const inside = parentId === null ? found : found.filter(f => f.parents?.includes(parentId));
  const pick = first(inside.length > 0 ? inside : found);
  return pick ? pick.id : (await drive.createFolder(name, parentId, { tsRole: role })).id;
}

export async function ensureLayout(drive: DriveClient): Promise<DriveLayout> {
  const rootId = await ensureRoleFolder(drive, 'root', 'Mudrak', null);
  const projectsId = await ensureRoleFolder(drive, 'projects', 'Projects', rootId);
  const backupsId = await ensureRoleFolder(drive, 'backups', 'Backups', rootId);
  return { rootId, projectsId, backupsId };
}

// Found by tsProject, so a rename in Drive is put back and two projects with one name never mix.
export async function ensureProjectFolder(drive: DriveClient, layout: DriveLayout, project: Project): Promise<DriveFile> {
  const found = first((await drive.findByAppProperty('tsRole', 'project')).filter(f => isFolder(f) && f.appProperties?.tsProject === project.id));
  if (!found) return drive.createFolder(project.name, layout.projectsId, { tsRole: 'project', tsProject: project.id });
  return found.name === project.name ? found : drive.updateMeta(found.id, { name: project.name });
}

// `known` maps folder paths to Drive ids. A folder missing from it is looked for among its parent's
// children before one is made, so a pass that starts without the map makes no second copy.
export async function ensureFolderPath(drive: DriveClient, projectFolderId: string, projectId: ProjectId, dir: string, known: Map<string, string>): Promise<string> {
  let parentId = projectFolderId;
  let path = '';
  for (const name of dir.split('/').filter(Boolean)) {
    path = path ? `${path}/${name}` : name;
    let id = known.get(path);
    if (!id) {
      const existing = first((await drive.listChildren(parentId)).filter(f => isFolder(f) && f.name === name && f.appProperties?.tsProject === projectId));
      id = existing ? existing.id : (await drive.createFolder(name, parentId, { tsRole: 'folder', tsProject: projectId })).id;
      known.set(path, id);
    }
    parentId = id;
  }
  return parentId;
}

async function findManifest(drive: DriveClient, projectId: ProjectId): Promise<DriveFile | undefined> {
  return first((await drive.findByAppProperty('tsRole', 'manifest')).filter(f => f.appProperties?.tsProject === projectId));
}

export async function writeManifest(drive: DriveClient, projectFolderId: string, manifest: TypstManifest, existing?: DriveFile): Promise<DriveFile> {
  const bytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`);
  const current = existing ?? (await findManifest(drive, manifest.projectId));
  if (current) return drive.updateContent(current.id, bytes);
  return drive.createFile({ name: MANIFEST_NAME, parentId: projectFolderId, appProperties: { tsRole: 'manifest', tsProject: manifest.projectId }, bytes, mimeType: 'application/json' });
}

// Null when there is none, or when what is there isn't a manifest of this project.
export async function readManifest(drive: DriveClient, projectId: ProjectId): Promise<TypstManifest | null> {
  const found = await findManifest(drive, projectId);
  if (!found) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(await drive.download(found.id))) as Partial<TypstManifest> | null;
    return parsed?.schema === 1 && parsed.projectId === projectId && Array.isArray(parsed.files) ? (parsed as TypstManifest) : null;
  } catch (err) {
    if (err instanceof SyntaxError) return null;
    throw err;
  }
}
