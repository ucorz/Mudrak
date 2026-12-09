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
import { openMudrakDbOrFallback } from '../storage/db';
import { isStorageFull } from '../storage/errors';
import { createIdbStore } from '../storage/idb-store';
import { createChannel } from '../storage/locks';
import { mountChrome } from './chrome';
import { mountDiagnostics } from './diagnostics-view';
import { mountExportDialog } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import type { ExplorerApi } from './explorer/explorer';
import { isFramed, showFramedBanner } from './frame-guard';
import { createEditor } from './editor/editor';
import { mountTabs, type TabsApi } from './editor/tabs';
import { type LayoutApi, mountLayout } from './layout';
import { setMessageElement, showMessage } from './message';
import { type PreviewApi, mountPreview } from './preview/preview';
import { createAutosave, engineFilesOf, openForBoot } from './project-loader';
import { safeStore, setSetting } from './settings';
import { shortcutFor, type Shortcut } from './shortcuts';
import { failureText, saveEditorImage } from './import-ui';
import { warmUpOnce } from './offline-warm';
import { mountProjectUi } from './project-ui';
import { showOtherTabBanner, stealIfAsked, takeProjectLock, withProjectEvents } from './read-only';
import { mountHistoryUi } from './history-ui';
import { createSession } from './session';
import { persistenceAsker, showStorageBanner } from './storage-banners';
import { mountStorageDialog } from './dialogs/storage';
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


async function boot(ui: LayoutApi, view: PreviewApi, client: EngineClient): Promise<void> {
  const status = mountStatus(ui.status);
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
  const opened = await openMudrakDbOrFallback().catch(() => null);
  let booted = false;
  const askPersistence = persistenceAsker(opened?.persistent === true);
  const store = opened ? withProjectEvents(createIdbStore(opened.db), () => {
    channel.post({ type: 'projects-changed' });
    if (booted) askPersistence();
  }) : null;
  let storageDialog: { open(): void } | null = null;
  const openStorage = opened && store ? () => (storageDialog ??= mountStorageDialog({ db: opened.db, store, inMemory: !opened.persistent, notify: showMessage })).open() : undefined;
  if (opened && !opened.persistent && root && openStorage) showStorageBanner(root, openStorage);
  exposeTestHook({ store });
  const early = await stealIfAsked(saved);
  // The project used last, or "Academic Paper" on a first visit (spec §9.5). A browser that blocks
  // IndexedDB still gets the template, unsaved, with a warning.
  const project = await openForBoot(store, absolute(import.meta.env.BASE_URL));
  if (project.warning) showMessage(project.warning);
  // Another tab editing this project makes this one read-only, with "Edit here instead".
  const lock = await takeProjectLock(project.projectId, early);
  const editing = !lock || lock.held;
  if (!editing && root && project.projectId) showOtherTabBanner(root, project.projectId);
  let lastDiagnostics: Diagnostic[] = [];
  const diagnosticsFor = (path: string) => lastDiagnostics.filter(d => !d.package && d.path === path);
  // The open project: which file is in the editor, the main file, and the latest text of each file.
  // After a file action it brings the engine, the editor and the tree up to date (M2-T07).
  const session = createSession(project, {
    store,
    engine: client,
    view: {
      showDoc: path => tabs?.showText(path),
      showTree(files, folders, main, open, moved) {
        tabs?.sync(files, moved);
        explorer?.show(files, folders, main);
        explorer?.select(tabs?.active() ?? open);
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
      scheduler.schedule();
      autosave.change(text);
    },
    onCursor: (line, col) => status.setCursor(line, col),
    ...(opened && project.projectId && editing ? { onHistory: () => safety?.openHistory() } : {}),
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
  // The Explorer with the file and project actions, import, templates and project export.
  const projectUi = mountProjectUi({
    el: ui.explorer, store, projectId: project.projectId, projectName: project.name, editing, session,
    base: absolute(import.meta.env.BASE_URL), switchTo, flush: () => autosave.flush(), openFile: path => void openFile(path), notify: showMessage, openStorage,
    ...(safety ? { openTrash: safety.openTrash } : {}),
  });
  booted = true;
  explorer = projectUi.explorer;
  const exporter = projectUi.exporter;
  explorer.show(project.files.map(f => f.path), project.folders, session.mainFile());
  explorer.select(session.openPath());
  async function openFile(path: string): Promise<void> {
    await tabs?.open(path);
    if (tabs?.active() === session.openPath()) editor.focus();
  }
  let firstPreview = true;
  // After the first successful compile the service worker stores the rest of the engine and fonts
  // (spec §8.1). M3-T02 shows the progress; e2e tests read it through the test hook.
  let warm: { done: number; total: number } | null = null;
  const askWarmUp = warmUpOnce('serviceWorker' in navigator ? navigator.serviceWorker : undefined, p => { warm = p; });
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
  const exportDialog = mountExportDialog(ui.dockActions, {
    onPdf: () => void exportPdf(),
    ...(exporter ? { onZip: () => void exporter.zip(), onFile: () => void exporter.currentFile() } : {}),
  });
  if (framed) exportDialog.disable();

  status.setText(mainText);
  client.ready.then(v => status.setTypst(v.typstVersion), () => showMessage(MSG.engineFailed));
  scheduler.schedule(true);

  actions = {
    compile: () => scheduler.schedule(true),
    save: () => {
      void autosave.flush().then(() => safety?.keeper.record(session.openPath(), 'save')).catch(() => undefined);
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
