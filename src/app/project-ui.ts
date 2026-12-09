import { MSG } from '../core/messages';
import type { ProjectId } from '../core/types';
import { isStorageFull } from '../storage/errors';
import type { ProjectStore } from '../storage/project-store';
import type { BusyTracker } from './busy';
import { mountTemplatesDialog } from './dialogs/templates';
import { downloadBlob } from './download';
import { createProjectExporter, type ProjectExporter } from './export-project';
import { createFileActions } from './explorer/actions';
import { type ExplorerApi, mountExplorer } from './explorer/explorer';
import { mountImport } from './import-ui';
import type { ProjectOffline } from './project-offline';
import { openSettingsDialog } from './settings-ui';
import { createUntitled } from './project-loader';
import type { Session } from './session';

// The Explorer and everything that changes projects from it: file and project actions (M2-T07),
// import (M2-T08), templates (M2-T10) and project export (M2-T11). A read-only tab (M2-T12) gets
// no file actions and no import. Moved out of main.ts to keep that file short.

export interface ProjectUiDeps {
  el: HTMLElement; store: ProjectStore | null; projectId: ProjectId | null; projectName: string; editing: boolean;
  session: Session; base: string;
  switchTo(id: ProjectId): Promise<void>; flush(): Promise<void>; openFile(path: string): void; notify(text: string): void;
  shownPath(): string;    // the file in the active tab, text or not
  openStorage?(): void;   // the Storage dialog (M2-T14), from the switcher's "Storage…"
  openTrash?(): void;     // the Trash dialog (M2-T13), from the switcher's "Trash…"
  busy?: BusyTracker;     // imports count as busy work (M3-T02)
  offline?: ProjectOffline | null;   // packages: download after an import, "Make available offline", the badge (M3-T06)
}

export function mountProjectUi(deps: ProjectUiDeps): { explorer: ExplorerApi; exporter: ProjectExporter | null; importDrop: ((dt: DataTransfer) => void) | null } {
  const { store, projectId, session, switchTo, notify } = deps;
  const stored = store && projectId ? { store, projectId } : null;
  let explorer: ExplorerApi | null = null;
  let templates: { open(): void } | null = null;

  const fileActions = stored && deps.editing ? createFileActions({
    ...stored, session, switchTo, flush: deps.flush, open: deps.openFile, notify, download: downloadBlob,
  }) : null;
  const importer = stored && deps.editing ? mountImport({
    ...stored, notify, flush: deps.flush, ...(deps.busy ? { busy: deps.busy } : {}), ...(deps.offline ? { offline: deps.offline } : {}),
    folder: () => explorer?.folder() ?? '',
    imported: async () => { await session.resync(); },
    openProject: id => void switchTo(id),
  }) : null;
  const exporter = stored ? createProjectExporter({
    ...stored, flush: deps.flush, openPath: deps.shownPath, download: downloadBlob, notify,
  }) : null;
  explorer = mountExplorer(deps.el, {
    projectName: deps.projectName,
    projectId,
    store,
    fileActions,
    importMenu: importer?.menu ?? [],
    projectMenu: [
      ...(exporter ? [{ label: 'Download project', run: () => void exporter.zip() }] : []),
      ...(deps.offline && deps.editing ? [{ label: 'Make available offline', run: () => void deps.offline?.make().catch((err: unknown) => notify(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked)) }] : []),
    ],
    ...(deps.offline ? { badge: p => deps.offline?.badge(p) ?? Promise.resolve(null) } : {}),
    ...(store ? { onTemplates: () => (templates ??= mountTemplatesDialog({ base: deps.base, store, switchTo: id => void switchTo(id), notify })).open() } : {}),
    onOpen: deps.openFile,
    onSwitch: id => void switchTo(id),
    actions: store ? [{
      id: 'new-project',
      label: 'New project',
      run: () => void createUntitled(store).then(p => switchTo(p.id), (err: unknown) => notify(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked)),
    }, ...(deps.openTrash ? [{ id: 'trash', label: 'Trash…', run: deps.openTrash }] : []),
    ...(deps.openStorage ? [{ id: 'storage', label: 'Storage…', run: deps.openStorage }] : []),
    { id: 'settings', label: 'Settings…', run: () => openSettingsDialog(deps.openStorage, notify) }] : [],
  });
  return { explorer, exporter, importDrop: importer?.drop ?? null };
}
