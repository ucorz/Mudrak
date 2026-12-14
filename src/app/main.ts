import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import './shell.css';
import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/wasm?url';
import { SETTINGS_KEYS } from '../core/constants';
import { MSG } from '../core/messages';
import { engineErrorText } from '../core/offline-state';
import type { Diagnostic, ProjectId } from '../core/types';
import { createEngineClient, type EngineClient } from '../engine/client';
import { isStorageFull } from '../storage/errors';
import { createChannel } from '../storage/locks';
import { registerAppCommands } from './app-commands';
import { createBusyTracker } from './busy';
import { mountChrome } from './chrome';
import { createCompileControl } from './compile-control';
import { watchEngineStart } from './engine-offline';
import { setupInstallPrompt } from './install-prompt';
import { mountOfflineStatus } from './offline-status';
import { mountDiagnostics } from './diagnostics-view';
import { downloadBlob } from './download';
import type { ExplorerApi } from './explorer/explorer';
import { isFramed, showFramedBanner } from './frame-guard';
import { createEditor } from './editor/editor';
import { mountTabs, type TabsApi } from './editor/tabs';
import { type LayoutApi, mountLayout } from './layout';
import { createFileOpener } from './open-file';
import { setMessageElement, showMessage } from './message';
import { type PreviewApi, mountPreview } from './preview/preview';
import { createAutosave, openForBoot, saveOnLeave, takeShareHash } from './project-loader';
import { connectProjectEngine } from './project-engine';
import { safeStore, setSetting } from './settings';
import { listenForShortcuts } from './shortcut-listener';
import type { Shortcut } from './shortcuts';
import { failureText, saveEditorImage } from './import-ui';
import { warmUpOnce } from './offline-warm';
import { mountPdfExport } from './pdf-export';
import { mountProjectUi } from './project-ui';
import { showOtherTabBanner, stealIfAsked, takeProjectLock } from './read-only';
import { mountHistoryUi } from './history-ui';
import { createSession } from './session';
import { startSafeMode } from './safe-mode-ui';
import { startNotices } from './notices-ui';
import { openProjectStorage } from './storage-banners';
import { mountStatus } from './status';
import { registerServiceWorker, swEnabled } from './sw-register';
import { showUpdateToast } from './update-toast';
import { exposeTestHook } from './test-hook';

document.documentElement.dataset.app = 'mudrak';
mountChrome(document, safeStore());
setupInstallPrompt(document.querySelector<HTMLButtonElement>('#btn-install'));
// Compiles, imports and sync count as busy: an update never reloads in the middle of one (spec §8.2).
const busy = createBusyTracker();
const showUpdate = (onReload: () => void) => showUpdateToast(document, busy, onReload);
const root = document.getElementById('app');
const layout = root ? mountLayout(root) : null;
if (layout) setMessageElement(layout.dockMessage);
// Counted before anything else can crash; in safe mode nothing compiles or syncs by itself (spec §9.3).
const safe = startSafeMode({ root, compile: () => actions?.compile() });

// The worker resolves font URLs against the manifest URL, so every URL it gets is absolute.
const absolute = (path: string) => new URL(path, document.baseURI).href;
const engine = createEngineClient({
  compilerWasmUrl: absolute(compilerWasmUrl),
  rendererWasmUrl: absolute(rendererWasmUrl),
  fontManifestUrl: absolute(`${import.meta.env.BASE_URL}fonts/manifest.json`),
});
const preview = layout ? mountPreview(layout.preview, engine, { onMessage: text => showMessage(text) }) : null;
exposeTestHook({ engine, preview, showUpdate });

// Inside another site's frame the app says so and keeps export (and, later, Drive) off (spec §12.2).
const framed = isFramed(window);
if (framed && root) showFramedBanner(root, MSG.framed);

void registerServiceWorker({
  container: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
  prod: import.meta.env.PROD,
  enabled: swEnabled(location.search),
  base: import.meta.env.BASE_URL,
  reload: () => location.reload(),
  showUpdate,
  showOfflineReady: () => undefined,
});

let actions: Record<Shortcut, () => void> | null = null;
listenForShortcuts(document, () => actions);

async function boot(ui: LayoutApi, view: PreviewApi, client: EngineClient): Promise<void> {
  const status = mountStatus(ui.status);
  const offline = mountOfflineStatus(ui.status, window);
  let explorer: ExplorerApi | null = null;
  // Other tabs hear about project changes and refresh their switcher (spec §8.5).
  let savedElsewhere: () => void = () => undefined;
  const saved = new Promise<void>(resolve => { savedElsewhere = resolve; });
  const channel = createChannel(m => {
    if (m.type !== 'projects-changed') return;
    savedElsewhere();
    void explorer?.switcher?.refresh();
  });
  // IndexedDB, or the same schema in memory when the browser blocks it (spec §8.4).
  const storage = await openProjectStorage({ root, notify: showMessage, projectsChanged: () => channel.post({ type: 'projects-changed' }) });
  const { opened, store, askPersistence, openStorage } = storage;
  exposeTestHook({ store });
  const early = await stealIfAsked(saved);
  // A share link's document, else the project used last, or "Academic Paper" on a first visit (spec
  // §9.4, §9.5). A browser that blocks IndexedDB still gets it, unsaved, with a warning.
  const project = await openForBoot(store, absolute(import.meta.env.BASE_URL), takeShareHash(window));
  if (project.warning) showMessage(project.warning);
  // Another tab editing this project makes this one read-only, with "Edit here instead"; a framed copy is read-only and takes no lock (spec §12.2 item 6).
  const lock = framed ? null : await takeProjectLock(project.projectId, early);
  const editing = !framed && (!lock || lock.held);
  storage.setCanWrite(editing);
  if (!editing && !framed && root && project.projectId) showOtherTabBanner(root, project.projectId);
  let lastDiagnostics: Diagnostic[] = [];
  const diagnosticsFor = (path: string) => lastDiagnostics.filter(d => !d.package && d.path === path);
  let paths = project.files.map(f => f.path);   // the project's files, for path autocomplete
  // The open project: which file is in the editor, the main file, and the latest text of each file.
  // After a file action it brings the engine, the editor and the tree up to date (M2-T07).
  const session = createSession(project, {
    store,
    engine: client,
    flush: () => autosave.flush(),
    reopen: files => projectEngine.open(files), unreadable: paths => projectEngine.reportUnreadable(paths),
    view: {
      showDoc: path => tabs?.showText(path),
      showTree(files, folders, main, open, moved) {
        paths = files;
        tabs?.sync(files, moved);
        explorer?.show(files, folders, main);
        explorer?.select(tabs?.active() ?? open);
        compiles.schedule();
      },
    },
  });
  // The engine gets the project before the editor takes keystrokes, so no edit can be overwritten
  // by the files read from storage.
  const projectEngine = connectProjectEngine({
    db: opened?.db ?? null, store, projectId: project.projectId, offline, warm: () => compiles.schedule(true), engine: client, session, notify: showMessage,
    flush: () => autosave.flush(), recompile: () => compiles.schedule(true), guard: run => compiles.guard(run),
  });
  await projectEngine.open(project.files);

  const autosave = createAutosave(text => {
    if (!store || !project.projectId || !session.openPath()) return Promise.resolve();
    return store.writeText(project.projectId, session.openPath(), text);
  }, {
    saved: () => {
      status.setSave(store && project.projectId ? MSG.savedLocally : '');
      askPersistence();
      void safety?.keeper.edited(session.openPath()).catch(() => undefined);
    },
    failed: err => showMessage(isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked),
  });
  lock?.onLost(() => void autosave.flush().finally(() => {
    channel.post({ type: 'projects-changed' });
    location.reload();
  }));
  const summary = document.getElementById('diagnostics-summary');
  const list = document.getElementById('diagnostics');
  const mainText = session.text(session.mainFile()) ?? '';
  const editor = createEditor(ui.editor, {
    doc: mainText,
    path: session.openPath(),
    // Each edit reaches the engine at once; the compile waits for the debounce (spec §6.5), and the
    // save for TIMING.autosaveMs (spec §7.1).
    onChange(text) {
      session.edit(text);
      status.setText(text);
      status.setSave('');
      compiles.schedule();
      autosave.change(text);
    },
    onCursor: (line, col) => status.setCursor(line, col),
    complete: { files: () => paths, currentFile: () => session.openPath(), packageSpecs: () => projectEngine.packageSpecs() },
    ...(opened && project.projectId && editing ? { onHistory: () => safety?.openHistory(), onDropFiles: dt => projectUi.importDrop?.(dt) } : {}),
    onImage: async file => {
      if (!store || !project.projectId) return null;
      const inserted = await saveEditorImage(store, project.projectId, session.openPath(), file).catch((err: unknown) => {
        showMessage(failureText(err));
        return null;
      });
      if (inserted) await session.resync();
      return inserted;
    },
  });
  if (!editing) editor.setReadOnly(true);
  // Spec §13's timing budgets are measured from navigation to these marks (perf.spec.ts).
  performance.mark('mudrak:editor-ready');
  // Tabs (M2-T09): the status bar, inline diagnostics and the tree follow the file shown.
  const tabsStrip = document.getElementById('editor-tabs');
  const tabs: TabsApi | null = tabsStrip ? mountTabs(tabsStrip, ui.editor, {
    editor, session, flush: () => autosave.flush(), download: downloadBlob,
    readBinary: async path => (store && project.projectId ? (await store.readFile(project.projectId, path))?.blob ?? null : null),
    shown(path, text) {
      if (text !== null) status.setText(text);
      editor.setDiagnostics(text === null ? [] : diagnosticsFor(path));
      explorer?.select(path);
    },
  }) : null;
  // Headings, search hits and errors open their file at their place (open-file.ts).
  const openFile = createFileOpener({ tabs: () => tabs, openPath: () => session.openPath(), goTo: (l, c) => editor.goTo(l, c), focus: () => editor.focus(), showEditor: () => ui.showPanel('editor'),
    phone: () => (document.getElementById('phone-tab-editor')?.getClientRects().length ?? 0) > 0, focusTab: () => document.querySelector<HTMLElement>('#editor-tabs [role="tab"][aria-selected="true"]')?.focus() });

  // A different project is opened by reloading into it, after the last edit is saved: every part of
  // the page (engine files, preview, undo history) then starts clean for it.
  const switchTo = async (id: ProjectId) => {
    await autosave.flush();
    setSetting(SETTINGS_KEYS.currentProject, id);
    location.reload();
  };
  // Local history and Trash (M2-T13), for the tab that edits the project.
  const safety = opened && store && project.projectId && editing ? mountHistoryUi({
    db: opened.db, store, projectId: project.projectId, session, tabs: () => tabs, flush: () => autosave.flush(), notify: showMessage,
  }) : null;
  const notices = startNotices({ root, db: opened?.db ?? null, store, projectId: project.projectId, editing, notify: showMessage });
  // The Explorer with the file and project actions, import, templates and project export.
  const projectUi = mountProjectUi({
    el: ui.explorer, store, projectId: project.projectId, projectName: project.name, editing, session,
    base: absolute(import.meta.env.BASE_URL), switchTo, flush: () => autosave.flush(), openFile: (path, line) => void openFile(path, line), notify: showMessage, copied: notices.copied, openStorage, offline: projectEngine.offline, engine: projectEngine,
    shownPath: () => tabs?.active() ?? session.openPath(), pending: () => autosave.pending(), folders: storage.folders, readOnly: () => editor.setReadOnly(true),
    ...(safety ? { openTrash: safety.openTrash } : {}), busy, driveOff: framed ? 'framed' : safe.on ? 'safe' : null, db: opened?.db ?? null,
  });
  storage.booted();
  explorer = projectUi.explorer;
  const exporter = projectUi.exporter;
  explorer.show(project.files.map(f => f.path), project.folders, session.mainFile());
  explorer.select(session.openPath());
  let firstPreview = true;
  // After the first successful compile the service worker stores the rest of the engine and fonts
  // (spec §8.1). M3-T02 shows the progress; e2e tests read it through the test hook.
  let warm: { done: number; total: number } | null = null;
  const askWarmUp = warmUpOnce('serviceWorker' in navigator ? navigator.serviceWorker : undefined, p => { warm = p; offline.setWarm(p); });
  exposeTestHook({ warmProgress: () => warm });
  const diagnostics = summary && list ? mountDiagnostics(summary, list, d => void openFile(d.path, d.line, d.col)) : null;
  // Compiles run under the watchdog; a stopped one restarts the engine and opens the project again.
  const compiles = createCompileControl({
    engine: client, safeMode: safe.on, busy, notify: showMessage, online: () => navigator.onLine,
    compile: () => projectEngine.compile(), reopen: () => projectEngine.reopen(), stopped: () => view.holdPages(), restarted: () => engineStart(),
    onResult(result) {
      // Warnings never hide the preview; after errors the last good pages stay (spec §6.6, §6.7).
      view.show(result).then(() => {
        safe.started();
        if (!firstPreview || result.pages.length === 0) return;
        firstPreview = false;
        performance.mark('mudrak:first-preview');
      }, () => showMessage(engineErrorText(navigator.onLine)));
      if (result.ok) askWarmUp();
      diagnostics?.show(result.diagnostics);
      explorer?.refreshOutline();
      lastDiagnostics = result.diagnostics;
      editor.setDiagnostics(diagnosticsFor(session.openPath()));
      status.setCompileMs(result.ms);
    },
  });

  const exportPdf = mountPdfExport({
    dockActions: ui.dockActions, client, mainFile: () => session.mainFile(), projectName: project.name,
    exporter, framed, notify: showMessage, failure: MSG.engineFailed, preview: view, share: { files: () => paths, text: path => session.text(path) },
  });

  status.setText(mainText);
  const showTypst = () => void client.ready.then(v => status.setTypst(v.typstVersion), () => safe.started());
  showTypst();
  // Offline before the engine was stored: say so, and start it again when the network returns. The
  // watchdog's restarts are watched the same way (compiles' `restarted`).
  const engineStart = watchEngineStart({
    engine: client, target: window, online: () => navigator.onLine, show: showMessage,
    restarted: () => { view.engineRestarted(); showTypst(); },
    reopen: () => projectEngine.reopen(),
  });
  compiles.schedule(true);

  actions = {
    compile: compiles.compileNow,
    save: () => {
      void autosave.flush().then(() => safety?.keeper.record(session.openPath(), 'save')).then(() => projectUi.syncNow()).catch(() => undefined);
      compiles.schedule(true);
    },
    exportPdf: () => void exportPdf(),
  };
  const texts = () => paths.flatMap(path => { const text = session.text(path); return text === undefined ? [] : [{ path, text }]; });
  registerAppCommands(window, {
    ...actions, toggleExplorer: ui.toggleExplorer, openHistory: safety ? () => safety.openHistory() : undefined,
    workspace: { files: () => paths, texts, open: (path, line, col) => void openFile(path, line, col) },
  });
  saveOnLeave(autosave, document, window);
}

// e2e tests that open their own documents wait for `booted`, so startup can't replace them.
const booted = layout && preview ? boot(layout, preview, engine).catch(() => showMessage(engineErrorText(navigator.onLine))) : Promise.resolve();
exposeTestHook({ booted });
