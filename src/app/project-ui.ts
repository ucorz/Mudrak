import type { IDBPDatabase } from 'idb';
import { SETTINGS_KEYS } from '../core/constants';
import { isFontPath } from '../core/font-packs';
import { MSG } from '../core/messages';
import type { ProjectId } from '../core/types';
import { isStorageFull } from '../storage/errors';
import type { MudrakSchema } from '../storage/db';
import type { ProjectStore } from '../storage/project-store';
import type { BusyTracker } from './busy';
import { registerCommand } from './commands';
import type { FontsDialogDeps } from './dialogs/fonts';
import { lazyOpen } from './lazy';
import { downloadBlob } from './download';
import { createProjectExporter, type ProjectExporter } from './export-project';
import { createFileActions } from './explorer/actions';
import { type LaunchQueue, setupFileLaunch } from './file-launch';
import { type ExplorerApi, mountExplorer } from './explorer/explorer';
import type { FolderProjects } from './folder-projects';
import { launchImporter, mountImport } from './import-ui';
import type { ProjectEngine } from './project-engine';
import type { ProjectOffline } from './project-offline';
import { tabStorage } from './read-only';
import { getSetting } from './settings';
import { openSettingsDialog } from './settings-ui';
import type { DriveOff } from './explorer/sync-view';
import { createUntitled } from './project-loader';
import type { Session } from './session';

// The Explorer and everything that changes projects from it: file and project actions (M2-T07),
// import (M2-T08), templates (M2-T10) and project export (M2-T11). A read-only tab (M2-T12) gets
// no file actions and no import. Moved out of main.ts to keep that file short.

export interface ProjectUiDeps {
  el: HTMLElement; store: ProjectStore | null; projectId: ProjectId | null; projectName: string; editing: boolean;
  session: Session; base: string;
  switchTo(id: ProjectId): Promise<void>; flush(): Promise<void>; openFile(path: string, line?: number): void; notify(text: string): void;
  shownPath(): string;    // the file in the active tab, text or not
  openStorage?(): void;   // the Storage dialog (M2-T14), from the switcher's "Storage…"
  openTrash?(): void;     // the Trash dialog (M2-T13), from the switcher's "Trash…"
  busy?: BusyTracker;     // imports count as busy work (M3-T02)
  offline?: ProjectOffline | null;   // packages: download after an import, "Make available offline", the badge (M3-T06)
  copied?(): void;       // the project zip was exported: a safe copy (M3-T09)
  engine?: Pick<ProjectEngine, 'reopen' | 'fontPacks'>;   // fonts: the Fonts dialog stores packs and opens the project again (M3-T07)
  folders?: FolderProjects | null;   // live local folders: opening one, and watching the open one (M4-T09)
  pending?(): boolean;               // keystrokes not saved yet: a file changed on disk then needs a choice
  readOnly?(): void;                 // the open folder can't be read, so the editor takes no typing
  driveOff?: DriveOff;               // framed or in safe mode: Google Drive stays off (M5-T04)
  db?: IDBPDatabase<MudrakSchema> | null;   // sync records, history and safe copies (M5-T06)
}

// The Fonts dialog (M3-T07) and its download code load on first use, so they stay out of the first download.
function fontsOpener(deps: FontsDialogDeps): () => void {
  let ready: Promise<{ open(): void }> | null = null;
  return () => {
    ready ??= import('./dialogs/fonts').then(m => m.mountFontsDialog(deps));
    ready.then(dialog => dialog.open(), () => {
      ready = null;
      deps.notify('Fonts could not be opened. Try again.');
    });
  };
}

export function mountProjectUi(deps: ProjectUiDeps): { explorer: ExplorerApi; exporter: ProjectExporter | null; importDrop: ((dt: DataTransfer) => void) | null; syncNow(): void } {
  const { store, projectId, session, switchTo, notify } = deps;
  const stored = store && projectId ? { store, projectId } : null;
  let explorer: ExplorerApi | null = null;
  const packs = deps.engine?.fontPacks;
  const openFonts = stored && packs && deps.engine ? fontsOpener({
    packs, base: deps.base, notify, reopen: deps.engine.reopen, ...(deps.busy ? { busy: deps.busy } : {}),
    projectFonts: async () => (await stored.store.listFiles(stored.projectId)).filter(f => isFontPath(f.path)).map(f => ({ path: f.path, size: f.size })),
  }) : undefined;

  const fileActions = stored && deps.editing ? createFileActions({
    ...stored, session, switchTo, flush: deps.flush, open: deps.openFile, notify, download: downloadBlob,
  }) : null;
  const importer = stored && deps.editing ? mountImport({
    ...stored, notify, flush: deps.flush, ...(deps.busy ? { busy: deps.busy } : {}), ...(deps.offline ? { offline: deps.offline } : {}), ...(openFonts ? { openFonts } : {}),
    folder: () => explorer?.folder() ?? '',
    imported: async () => { await session.resync(); },
    openProject: id => void switchTo(id),
  }) : null;
  const exporter = stored ? createProjectExporter({
    ...stored, flush: deps.flush, openPath: deps.shownPath, download: downloadBlob, notify, ...(deps.copied ? { copied: deps.copied } : {}),
  }) : null;
  const failedToStore = (err: unknown) => notify(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked);
  const makeOffline = () => void deps.offline?.make().catch(failedToStore);
  // The Templates dialog loads when first opened (spec §13). New project opens it too, with a blank
  // project as its first choice (M6-U7), whose failure keeps the wording New project had (review).
  const blank = (s: ProjectStore) => createUntitled(s).catch((err: unknown) => { throw new Error(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked); });
  const openTemplates = store ? lazyOpen(() => import('./dialogs/templates').then(m => m.mountTemplatesDialog({ base: deps.base, store, switchTo: id => void switchTo(id), notify, createBlank: () => blank(store) })), () => notify(MSG.openFailed)) : null;
  const openSettings = () => openSettingsDialog(deps.openStorage, notify, openFonts);
  // The Sync tab (M5-T04) loads on its first view. Someone who connected Drive before gets Google's
  // sign-in script once the page is idle, so Reconnect needs one click; a project that syncs starts
  // its sync controller at once, so its edits are synced (M5-T06).
  const db = deps.db;
  const sync = stored && db ? { ...stored, db, editing: deps.editing, ...(deps.busy ? { busy: deps.busy } : {}), flush: deps.flush, resync: async () => { await session.resync(); }, switchTo: (id: ProjectId) => void switchTo(id) } : null;
  const syncDeps = { off: deps.driveOff ?? null, doc: document, win: window, buildClientId: String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''), notify, openSettings, sync };
  let syncModule: typeof import('./explorer/sync-view') | null = null;
  const syncView = () => import('./explorer/sync-view').then(m => (syncModule = m));
  if (!syncDeps.off) {
    void (stored ? stored.store.getProject(stored.projectId) : Promise.resolve(undefined)).then(p => {
      if (p?.sync.enabled) return syncView().then(m => m.startSync(syncDeps));
      if (getSetting(SETTINGS_KEYS.driveOptIn) === 'true') return syncView().then(m => m.prepareDrive(syncDeps));
    }).catch(() => undefined);
  }
  const folders = deps.folders;
  const openFolder = folders?.canOpen && importer ? () => folders.open(switchTo) : null;
  explorer = mountExplorer(deps.el, {
    projectName: deps.projectName,
    projectId,
    store,
    fileActions,
    importMenu: importer?.menu ?? [],
    ...(openFolder ? { openFolder } : {}),
    projectMenu: [
      ...(exporter ? [{ label: 'Download project', run: () => void exporter.zip() }] : []),
      ...(deps.offline && deps.editing ? [{ label: 'Make available offline', run: makeOffline }] : []),
    ],
    ...(deps.offline ? { badge: p => deps.offline?.badge(p) ?? Promise.resolve(null) } : {}),
    ...(openTemplates ? { onTemplates: openTemplates } : {}),
    onOpen: deps.openFile,
    outline: { mainFile: () => session.mainFile(), text: path => session.text(path), jump: (path, line) => deps.openFile(path, line) },
    sync: pane => void syncView().then(m => m.mountSyncView(pane, syncDeps), () => notify(MSG.openFailed)),
    onSwitch: id => void switchTo(id),
    actions: store ? [{
      id: 'new-project',
      label: 'New project…',
      run: () => openTemplates?.(),
    }, ...(deps.openTrash ? [{ id: 'trash', label: 'Trash…', run: deps.openTrash }] : []),
    ...(deps.openStorage ? [{ id: 'storage', label: 'Storage…', run: deps.openStorage }] : []),
    { id: 'settings', label: 'Settings…', run: openSettings }] : [],
  });
  // Files opened from the OS (M4-T10) are imported like any other. Each becomes a new project, which
  // needs no lock, so a tab that can't edit its project takes them too (M4 review).
  const launched = importer?.launched ?? (stored ? launchImporter({ ...stored, notify, openProject: id => void switchTo(id), ...(deps.busy ? { busy: deps.busy } : {}) }) : null);
  if (launched) setupFileLaunch({ launchQueue: (window as { launchQueue?: LaunchQueue }).launchQueue, onFiles: launched, handled: tabStorage() });
  // The palette's commands (M4-T04) for what this module mounts, under the same conditions.
  for (const item of importer?.menu ?? []) registerCommand({ id: `import-${item.label.replace('…', '').toLowerCase()}`, title: `Import ${item.label.toLowerCase()}`, run: item.run });
  if (openTemplates) registerCommand({ id: 'templates', title: 'Templates…', run: openTemplates });
  if (openTemplates) registerCommand({ id: 'new-project', title: 'New project…', run: openTemplates });
  if (store) registerCommand({ id: 'settings', title: 'Settings…', run: openSettings });
  if (store && deps.openStorage) registerCommand({ id: 'storage', title: 'Storage…', run: deps.openStorage });
  if (store && deps.openTrash) registerCommand({ id: 'trash', title: 'Trash…', run: deps.openTrash });
  if (exporter) registerCommand({ id: 'export-zip', title: 'Export project as zip', run: () => void exporter.zip() });
  if (deps.offline && deps.editing) registerCommand({ id: 'make-offline', title: 'Make available offline', run: makeOffline });
  if (openFolder) registerCommand({ id: 'open-folder', title: 'Open folder (live)…', run: openFolder });
  folders?.watch({ projectId, editing: deps.editing, session, pending: deps.pending ?? (() => false), switchTo, ...(deps.readOnly ? { readOnly: deps.readOnly } : {}) });
  return { explorer, exporter, importDrop: importer?.drop ?? null, syncNow: () => syncModule?.syncNow() };
}
