import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import './shell.css';
import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/wasm?url';
import { SETTINGS_KEYS, TIMING } from '../core/constants';
import { MSG } from '../core/messages';
import type { Diagnostic, ProjectId } from '../core/types';
import { createEngineClient, type EngineClient } from '../engine/client';
import { createCompileScheduler } from '../engine/scheduler';
import { openMudrakDb } from '../storage/db';
import { isStorageFull } from '../storage/errors';
import { createIdbStore } from '../storage/idb-store';
import type { ProjectStore } from '../storage/project-store';
import { mountChrome } from './chrome';
import { mountDiagnostics } from './diagnostics-view';
import { mountExportDialog } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import { createFileActions } from './explorer/actions';
import { type ExplorerApi, mountExplorer } from './explorer/explorer';
import { isFramed, showFramedBanner } from './frame-guard';
import { createEditor } from './editor/editor';
import { type LayoutApi, mountLayout } from './layout';
import { setMessageElement, showMessage } from './message';
import { type PreviewApi, mountPreview } from './preview/preview';
import { createAutosave, createUntitled, engineFilesOf, openStartupProject, openUnsaved } from './project-loader';
import { safeStore, setSetting } from './settings';
import { shortcutFor, type Shortcut } from './shortcuts';
import { requestWarmOffline } from './offline-warm';
import { createSession } from './session';
import { mountStatus } from './status';
import { registerServiceWorker, swEnabled } from './sw-register';
import { exposeTestHook } from './test-hook';

document.documentElement.dataset.app = 'mudrak';
mountChrome(document, safeStore());
const root = document.getElementById('app');
const layout = root ? mountLayout(root) : null;
if (layout) setMessageElement(layout.dockMessage);

// The worker resolves font URLs against the manifest URL, so every URL it gets is absolute.
const absolute = (path: string) => new URL(path, document.baseURI).href;
const engine = createEngineClient({
  compilerWasmUrl: absolute(compilerWasmUrl),
  rendererWasmUrl: absolute(rendererWasmUrl),
  fontManifestUrl: absolute(`${import.meta.env.BASE_URL}fonts/manifest.json`),
});
const preview = layout ? mountPreview(layout.preview, engine, { onMessage: text => showMessage(text) }) : null;
exposeTestHook({ engine, preview });

// Inside another site's frame the app says so and keeps export (and, later, Drive) off (spec §12.2).
const framed = isFramed(window);
if (framed && root) showFramedBanner(root, MSG.framed);

void registerServiceWorker({
  container: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
  prod: import.meta.env.PROD,
  enabled: swEnabled(location.search),
  base: import.meta.env.BASE_URL,
  reload: () => location.reload(),
  // M3-T02 replaces this with the update toast and adds the offline-ready indicator.
  showUpdate: onReload => showMessage(MSG.updateReady, { label: 'Reload', run: onReload }),
  showOfflineReady: () => undefined,
});

// Mod+Enter compiles now, Mod+S saves now and compiles, Mod+Shift+E exports a PDF (spec §9.6). The
// listener runs from the start, in the capture phase: before CodeMirror (whose default keymap would
// insert a blank line) and before the browser's own Save dialog, even while startup is still running.
let actions: Record<Shortcut, () => void> | null = null;
document.addEventListener('keydown', e => {
  const shortcut = shortcutFor(e);
  if (!shortcut) return;
  e.preventDefault();
  e.stopPropagation();
  actions?.[shortcut]();
}, true);


// The project used last, or "Academic Paper" on a first visit (spec §9.5). A browser that blocks
// IndexedDB still gets the template, unsaved, with a warning.
async function openProject(store: ProjectStore | null, base: string) {
  let failure: unknown = null;
  if (store) {
    const opened = await openStartupProject(store, base).catch((err: unknown) => {
      failure = err;
      return null;
    });
    if (opened) {
      const { project } = opened;
      return { projectId: project.id, name: project.name, mainFile: project.mainFile, files: opened.files, folders: await store.listFolders(project.id) };
    }
  }
  showMessage(isStorageFull(failure) ? MSG.storageFull : MSG.storageBlocked);
  return { projectId: null, folders: [] as string[], ...(await openUnsaved(base)) };
}

async function boot(ui: LayoutApi, view: PreviewApi, client: EngineClient): Promise<void> {
  const status = mountStatus(ui.status);
  const store = await openMudrakDb().then(createIdbStore, () => null);
  exposeTestHook({ store });
  const project = await openProject(store, absolute(import.meta.env.BASE_URL));
  let lastDiagnostics: Diagnostic[] = [];
  const diagnosticsFor = (path: string) => lastDiagnostics.filter(d => !d.package && d.path === path);
  let explorer: ExplorerApi | null = null;
  // The open project: which file is in the editor, the main file, and the latest text of each file.
  // After a file action it brings the engine, the editor and the tree up to date (M2-T07).
  const session = createSession(project, {
    store,
    engine: client,
    view: {
      showDoc: (path, text) => showDoc(path, text),
      showTree(files, folders, main, open) {
        explorer?.show(files, folders, main);
        explorer?.select(open);
        scheduler.schedule();
      },
    },
  });
  // The engine gets the project before the editor takes keystrokes, so no edit can be overwritten
  // by the files read from storage.
  client.openProject({ mainFile: session.mainFile(), files: await engineFilesOf(project.files) });

  const autosave = createAutosave(text => {
    if (!store || !project.projectId) return Promise.resolve();
    return store.writeText(project.projectId, session.openPath(), text);
  }, {
    saved: () => status.setSave(store && project.projectId ? MSG.savedLocally : ''),
    failed: err => showMessage(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked),
  });
  const summary = document.getElementById('diagnostics-summary');
  const list = document.getElementById('diagnostics');
  const mainText = session.text(session.mainFile()) ?? '';
  const editor = createEditor(ui.editor, {
    doc: mainText,
    // Each edit reaches the engine at once; the compile waits for the debounce (spec §6.5), and the
    // save for TIMING.autosaveMs (spec §7.1).
    onChange(text) {
      session.edit(text);
      status.setText(text);
      status.setSave('');
      scheduler.schedule();
      autosave.change(text);
    },
    onCursor: (line, col) => status.setCursor(line, col),
  });
  // Spec §13's timing budgets are measured from navigation to these marks (perf.spec.ts).
  performance.mark('mudrak:editor-ready');
  function showDoc(path: string, text: string): void {
    editor.setDoc(text);
    status.setText(text);
    editor.setDiagnostics(diagnosticsFor(path));
  }

  // A different project is opened by reloading into it, after the last edit is saved: every part of
  // the page (engine files, preview, undo history) then starts clean for it.
  const switchTo = async (id: ProjectId) => {
    await autosave.flush();
    setSetting(SETTINGS_KEYS.currentProject, id);
    location.reload();
  };
  const fileActions = store && project.projectId ? createFileActions({
    store, projectId: project.projectId, session, switchTo,
    flush: () => autosave.flush(), open: path => void openFile(path), notify: showMessage, download: downloadBlob,
  }) : null;
  explorer = mountExplorer(ui.explorer, {
    projectName: project.name,
    store,
    fileActions,
    onOpen: path => void openFile(path),
    onSwitch: id => void switchTo(id),
    actions: store ? [{
      id: 'new-project',
      label: 'New project',
      run: () => void createUntitled(store).then(p => switchTo(p.id), (err: unknown) => showMessage(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked)),
    }] : [],
  });
  explorer.show(project.files.map(f => f.path), project.folders, session.mainFile());
  explorer.select(session.openPath());
  // A text file opens in the editor; images and other binaries get viewers in M2-T09.
  async function openFile(path: string): Promise<void> {
    if (path !== session.openPath() && session.text(path) !== undefined) {
      await autosave.flush();
      session.open(path);
      showDoc(path, session.text(path) ?? '');
      explorer?.select(path);
    }
    editor.focus();
  }
  let firstPreview = true;
  // After the first successful compile the service worker stores the rest of the engine and fonts
  // (spec §8.1). On a first visit it may take control of the page a moment later. M3-T02 shows the
  // progress; e2e tests read it through the test hook.
  let warm: { done: number; total: number } | null = null;
  let warmAsked = false;
  const askWarmUp = () => {
    if (warmAsked || !('serviceWorker' in navigator)) return;
    warmAsked = true;
    const container = navigator.serviceWorker;
    const ask = () => requestWarmOffline(container, p => { warm = p; });
    if (container.controller) ask();
    else container.addEventListener('controllerchange', ask, { once: true });
  };
  exposeTestHook({ warmProgress: () => warm });
  const diagnostics = summary && list ? mountDiagnostics(summary, list, d => editor.goTo(d.line, d.col)) : null;
  const scheduler = createCompileScheduler({
    debounceMs: TIMING.compileDebounceMs,
    run: () => client.compile(session.mainFile()).catch((err: unknown) => {
      showMessage(MSG.engineFailed);
      throw err;
    }),
    onResult(result) {
      // Warnings never hide the preview; after errors the last good pages stay (spec §6.6, §6.7).
      view.show(result).then(() => {
        if (!firstPreview || result.pages.length === 0) return;
        firstPreview = false;
        performance.mark('mudrak:first-preview');
      }, () => showMessage(MSG.engineFailed));
      if (result.ok) askWarmUp();
      diagnostics?.show(result.diagnostics);
      lastDiagnostics = result.diagnostics;
      editor.setDiagnostics(diagnosticsFor(session.openPath()));
      status.setCompileMs(result.ms);
    },
  });

  // PDF of the main file, downloaded as <project-slug>.pdf (spec §6.8). A document with errors gives
  // no PDF, and the message names the first error.
  const exportPdf = async () => {
    if (framed) return;
    try {
      const bytes = await client.exportPdf(session.mainFile());
      downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${slugify(project.name)}.pdf`);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : MSG.engineFailed);
    }
  };
  const exportDialog = mountExportDialog(ui.dockActions, { onPdf: () => void exportPdf() });
  if (framed) exportDialog.disable();

  status.setText(mainText);
  client.ready.then(v => status.setTypst(v.typstVersion), () => showMessage(MSG.engineFailed));
  scheduler.schedule(true);

  actions = {
    compile: () => scheduler.schedule(true),
    save: () => {
      void autosave.flush();
      scheduler.schedule(true);
    },
    exportPdf: () => void exportPdf(),
  };
  // A pending save is started when the page is hidden. Saving is asynchronous (the hash comes first),
  // so a reload or close while one is pending asks first instead of losing the last keystrokes.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void autosave.flush();
  });
  window.addEventListener('beforeunload', e => {
    if (!autosave.pending()) return;
    void autosave.flush();
    e.preventDefault();
  });
}

// e2e tests that open their own documents wait for `booted`, so startup can't replace them.
const booted = layout && preview ? boot(layout, preview, engine).catch(() => showMessage(MSG.engineFailed)) : Promise.resolve();
exposeTestHook({ booted });
