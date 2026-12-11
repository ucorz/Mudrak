import type { ProjectId } from '../core/types';
import { classifyFile } from '../import/classify';
import { type ConflictChoice, resolveConflict } from '../sync/resolve';
import type { SyncConflict, SyncDeps } from '../sync/sync-engine';
import type { ConflictItem } from './dialogs/conflicts';

// Drive conflicts in the conflict dialog (spec §11.4, M5-T07): each side's text for a diff, or an
// image's bytes for thumbnails, or sizes and dates; then each answer is carried out. A file left
// without an answer is kept both ways, which loses nothing.

type Deps = SyncDeps & { projectId: ProjectId };

async function itemFor(c: SyncConflict, deps: Deps): Promise<ConflictItem> {
  const { store, drive, projectId } = deps;
  const local = c.kind === 'deleted-here' ? undefined : await store.readFile(projectId, c.path);
  const remote = c.kind === 'deleted-other' ? undefined : (await drive.findByAppProperty('tsFile', c.fileId)).find(f => f.appProperties?.tsProject === projectId);
  const bytes = remote ? await drive.download(remote.id) : null;
  const otherText = bytes && classifyFile(c.path, bytes) === 'text' ? new TextDecoder().decode(bytes) : undefined;
  return {
    path: c.path, kind: c.kind,
    ...(local?.text !== undefined ? { localText: local.text } : {}),
    ...(local?.blob ? { localBlob: local.blob } : {}),
    ...(otherText !== undefined ? { otherText } : {}),
    ...(bytes && otherText === undefined ? { otherBlob: new Blob([bytes as Uint8Array<ArrayBuffer>]) } : {}),
    ...(local ? { localSize: local.size, localTime: local.updatedAt } : {}),
    ...(remote ? { otherSize: remote.size ? Number(remote.size) : bytes?.length, otherTime: remote.modifiedTime ? Date.parse(remote.modifiedTime) : undefined } : {}),
  };
}

export async function resolveWithDialog(conflicts: SyncConflict[], deps: Deps): Promise<void> {
  const items = await Promise.all(conflicts.map(c => itemFor(c, deps)));
  const { openConflictDialog } = await import('./dialogs/conflicts');
  const chosen: Map<string, ConflictChoice> = await openConflictDialog(items, { otherLabel: 'Drive' });
  for (const c of conflicts) await resolveConflict(c, chosen.get(c.path) ?? 'keep-both', deps);
}
