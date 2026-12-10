import { MSG } from '../core/messages';
import { extname, numberedPath } from '../core/paths';
import type { ProjectId } from '../core/types';
import { collectFromDataTransfer, collectFromFiles, collectFromZipFile, type ImportEntry } from '../import/collect';
import type { ImportReport } from '../import/run';
import { createZipClient, type ZipClient } from '../import/zip-client';
import { isStorageFull } from '../storage/errors';
import type { ProjectStore } from '../storage/project-store';
import type { BusyTracker } from './busy';
import type { askNameConflict } from './dialogs/name-conflict';
import type { showImportReport } from './dialogs/import-report';
import { imageExtension, pastedImageName } from './editor/paste-image';
import type { MenuItem } from './explorer/context-menu';
import { routeLaunchedFile } from './file-launch';
import type { ProjectOffline } from './project-offline';

// Importing (spec §7.2): the Import menu's three pickers, a drop anywhere on the window, and images
// pasted into the editor. A folder or a zip becomes a new project; plain files go into the open
// project, in the folder chosen. Each import ends with the report.

export interface ImportDeps {
  store: ProjectStore;
  projectId: ProjectId;
  folder(): string;                                  // where plain files go
  flush(): Promise<void>;                            // saves the last keystrokes before an import writes
  imported(report: ImportReport): Promise<void>;     // after an import into the open project
  openProject(id: ProjectId): void;
  notify(text: string): void;
  offline?: Pick<ProjectOffline, 'afterImport'>;     // downloads the packages an import brings, for the report (M3-T06)
  busy?: BusyTracker;                                // a reload waits while an import runs (spec §8.2)
  openFonts?(): void;                                // the Fonts dialog, from the report's fonts line (M3-T07)
}

const SUPPORTS_FOLDERS = typeof HTMLInputElement !== 'undefined' && 'webkitdirectory' in HTMLInputElement.prototype;

function picker(accept: string, folder: boolean, onFiles: (input: HTMLInputElement) => void): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'file';
  input.hidden = true;
  input.multiple = !accept;
  if (accept) input.accept = accept;
  if (folder) input.webkitdirectory = true;
  input.addEventListener('change', () => {
    if (input.files?.length) onFiles(input);
  });
  document.body.append(input);
  return input;
}

// What the dock says when an import or a pasted image can't be saved: a full disk, or the browser's
// own reason.
export const failureText = (err: unknown): string => (isStorageFull(err) ? MSG.storageFull : err instanceof Error ? err.message : MSG.storageBlocked);

// The report and the name-conflict dialog load with the first import that needs them (spec §13).
const showReport = async (...args: Parameters<typeof showImportReport>) => (await import('./dialogs/import-report')).showImportReport(...args);
const onConflict = async (...args: Parameters<typeof askNameConflict>) => (await import('./dialogs/name-conflict')).askNameConflict(...args);
// Planning and running an import load with the first import too; collecting stays, since a drop's
// items must be read before anything waits.
const pipeline = async () => {
  const [{ planImport }, { runImport }] = await Promise.all([import('../import/plan'), import('../import/run')]);
  return { planImport, runImport };
};

// Imports that make a new project: a folder, a zip, a file launched from the OS. None of them writes
// to the open project, so a tab that can't edit it can run them too (M4 review: a file launched while
// Mudrak is open lands in a new window, read-only on the project the first one edits).
type NewProjectDeps = Pick<ImportDeps, 'store' | 'projectId' | 'openProject' | 'notify' | 'offline' | 'busy'>;

function newProjectImports(deps: NewProjectDeps) {
  let zip: ZipClient | null = null;
  const failed = (err: unknown) => deps.notify(failureText(err));
  // `open` (a file launched from the OS, M4-T10) opens the new project at once when it imported.
  async function asProject(entries: ImportEntry[], fallbackName: string, open = false): Promise<void> {
    const { planImport, runImport } = await pipeline();
    const plan = planImport(entries);
    const report = await runImport(plan, { kind: 'new', name: plan.projectName ?? fallbackName }, { store: deps.store });
    if (open && report.imported > 0) {
      deps.openProject(report.projectId);
      return;
    }
    const packages = report.imported > 0 ? await deps.offline?.afterImport(report.projectId) : undefined;
    await showReport(report, { onOpen: () => deps.openProject(report.projectId), ...(await mainChoices(report, async () => undefined)), ...(packages ? { packages } : {}) });
  }
  // The report's "Change" for the main file: any .typ file of the project.
  async function mainChoices(report: ImportReport, changed: () => Promise<void>) {
    const paths = (await deps.store.listFiles(report.projectId)).map(f => f.path).filter(p => extname(p) === 'typ').sort();
    const onChangeMain = (path: string) => void deps.store.updateProject(report.projectId, { mainFile: path }).then(changed).catch(failed);
    return { mainChoices: paths, onChangeMain };
  }
  const run = (work: () => Promise<void>) => {
    const end = deps.busy?.begin('import');
    void work().catch(failed).finally(() => end?.());
  };
  // A zip becomes a new project named after it. One the guard turns down imports nothing, and the
  // report says why.
  async function importZip(file: File): Promise<void> {
    zip ??= createZipClient();
    const { entries, verdict } = await collectFromZipFile(file, zip);
    if (verdict.ok) return asProject(entries, file.name.replace(/\.zip$/i, ''));
    const reason = verdict.reason === 'too-many-entries' ? 'project-limit' : 'too-large';
    await showReport({ projectId: deps.projectId, imported: 0, bytes: 0, mainFile: null, fonts: [], skipped: [{ path: file.name, reason, detail: verdict.detail }] }, {});
  }
  // Files opened from the OS (M4-T10): a .typ becomes a project named after it and opens; a .zip
  // goes through the zip import, report included. Each passes the same checks as any import.
  const launched = (launchedFiles: File[]) => {
    for (const file of launchedFiles) {
      const route = routeLaunchedFile(file.name);
      if (route === 'zip') run(() => importZip(file));
      if (route === 'typ') run(() => asProject(collectFromFiles([file]), file.name.replace(/\.typ$/i, ''), true));
    }
  };
  return { asProject, mainChoices, run, importZip, launched };
}

// Launched files for a tab with no Import menu: one that can't edit its project.
export function launchImporter(deps: NewProjectDeps): (files: File[]) => void {
  return newProjectImports(deps).launched;
}

export function mountImport(deps: ImportDeps): { menu: MenuItem[]; drop(dt: DataTransfer): void; launched(files: File[]): void } {
  const { asProject, mainChoices, run, importZip, launched } = newProjectImports(deps);

  async function intoProject(entries: ImportEntry[]): Promise<void> {
    await deps.flush();
    const folder = deps.folder();
    const files = await deps.store.listFiles(deps.projectId);
    const inside = files.filter(f => folder === '' || f.path.startsWith(`${folder}/`));
    const { planImport, runImport } = await pipeline();
    const plan = planImport(entries, {
      existingPaths: inside.map(f => (folder === '' ? f.path : f.path.slice(folder.length + 1))),
      existingBytes: files.reduce((sum, f) => sum + f.size, 0),
    });
    const report = await runImport(plan, { kind: 'existing', projectId: deps.projectId, folder, onConflict }, { store: deps.store });
    await deps.imported(report);
    const packages = report.imported > 0 ? await deps.offline?.afterImport(report.projectId) : undefined;
    // The fonts line opens the Fonts dialog, which shows the open project: so only for an import into it.
    await showReport(report, { ...(await mainChoices(report, () => deps.imported(report))), ...(packages ? { packages } : {}), ...(deps.openFonts ? { onFonts: deps.openFonts } : {}) });
  }

  const files = picker('', false, input => run(() => intoProject(collectFromFiles(input.files ?? []))));
  const folderInput = picker('', true, input => run(() => asProject(collectFromFiles(input.files ?? []), 'Imported folder')));
  const zipInput = picker('.zip,application/zip', false, input => run(async () => {
    const file = input.files?.[0];
    if (file) await importZip(file);
  }));
  for (const input of [files, folderInput, zipInput]) input.addEventListener('change', () => queueMicrotask(() => { input.value = ''; }));

  // A drop of files from outside the page: a folder in it makes a new project. The items are read
  // inside the drop handler, before anything waits (collectFromDataTransfer).
  const overlay = document.createElement('div');
  overlay.className = 'drop-overlay';
  overlay.hidden = true;
  overlay.textContent = 'Drop files, folders or a zip to import them';
  document.body.append(overlay);
  const fromOutside = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
  window.addEventListener('dragover', e => {
    if (!fromOutside(e) || e.defaultPrevented) return;
    e.preventDefault();
    overlay.hidden = false;
  });
  window.addEventListener('dragleave', e => { if (e.relatedTarget === null) overlay.hidden = true; });
  // Also called by the editor, which takes the drop event itself (review M2-R); called inside the
  // drop handler either way, so the items are still readable.
  function dropped(dt: DataTransfer): void {
    const items = [...dt.items];
    const hasFolder = items.some(item => item.webkitGetAsEntry()?.isDirectory);
    const single = items.length === 1 ? items[0].getAsFile() : null;
    const collecting = collectFromDataTransfer(dt);
    run(async () => {
      if (single && /\.zip$/i.test(single.name)) return importZip(single);
      const entries = await collecting;
      await (hasFolder ? asProject(entries, 'Imported folder') : intoProject(entries));
    });
  }
  window.addEventListener('drop', e => {
    overlay.hidden = true;
    if (!fromOutside(e) || e.defaultPrevented || !e.dataTransfer) return;
    e.preventDefault();
    dropped(e.dataTransfer);
  });

  return {
    drop: dropped,
    launched,
    menu: [
      { label: 'Files…', testid: 'menu-import-files', run: () => files.click() },
      ...(SUPPORTS_FOLDERS ? [{ label: 'Folder…', testid: 'menu-import-folder', run: () => folderInput.click() }] : []),
      { label: 'Zip…', testid: 'menu-import-zip', run: () => zipInput.click() },
    ],
  };
}

// An image pasted or dropped into the editor: saved under assets/ and referenced from the open
// file, with a root path when the open file sits in a folder (Typst reads relative paths from the
// file that uses them).
export async function saveEditorImage(store: ProjectStore, projectId: ProjectId, openPath: string, file: File): Promise<string | null> {
  const ext = imageExtension(file.type);
  if (!ext) return null;
  // Two images pasted in the same second get "name (2)" and so on, rather than one replacing the other.
  const first = pastedImageName(new Date(), ext);
  let path = first;
  for (let n = 2; await store.readFile(projectId, path); n++) path = numberedPath(first, n);
  await store.writeBinary(projectId, path, file);
  return `#image("${openPath.includes('/') ? '/' : ''}${path}")`;
}
