import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import './shell.css';
import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/wasm?url';
import { TIMING } from '../core/constants';
import { MSG } from '../core/messages';
import { createEngineClient, type EngineClient } from '../engine/client';
import { createCompileScheduler } from '../engine/scheduler';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import type { ProjectStore } from '../storage/project-store';
import { mountChrome } from './chrome';
import { mountDiagnostics } from './diagnostics-view';
import { mountExportDialog } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import { isFramed, showFramedBanner } from './frame-guard';
import { createEditor } from './editor/editor';
import { type LayoutApi, mountLayout } from './layout';
import { setMessageElement, showMessage } from './message';
import { type PreviewApi, mountPreview } from './preview/preview';
import { createAutosave, engineFilesOf, openStartupProject, openUnsaved } from './project-loader';
import { safeStore } from './settings';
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

// The project used last, or "Academic Paper" on a first visit (spec §9.5). A browser that blocks
// IndexedDB still gets the template, unsaved, with a warning.
async function openProject(store: ProjectStore | null, base: string) {
  if (store) {
    const opened = await openStartupProject(store, base).catch(() => null);
    if (opened) return { projectId: opened.project.id, name: opened.project.name, mainFile: opened.project.mainFile, files: opened.files };
  }
  showMessage(MSG.storageBlocked);
  return { projectId: null, ...(await openUnsaved(base)) };
}

async function boot(ui: LayoutApi, view: PreviewApi, client: EngineClient): Promise<void> {
  const status = mountStatus(ui.status);
  const store = await openMudrakDb().then(createIdbStore, () => null);
  exposeTestHook({ store });
  const project = await openProject(store, absolute(import.meta.env.BASE_URL));
  const mainFile = project.mainFile;
  const mainText = project.files.find(f => f.path === mainFile)?.text ?? '';

  const autosave = createAutosave(text => {
    if (!store || !project.projectId) return Promise.resolve();
    return store.writeText(project.projectId, mainFile, text);
  }, {
    saved: () => status.setSave(store && project.projectId ? MSG.savedLocally : ''),
    failed: err => showMessage(err instanceof DOMException && err.name === 'QuotaExceededError' ? MSG.storageFull : MSG.storageBlocked),
  });
  const summary = document.getElementById('diagnostics-summary');
  const list = document.getElementById('diagnostics');
  const editor = createEditor(ui.editor, {
    doc: mainText,
    // Each edit reaches the engine at once; the compile waits for the debounce (spec §6.5), and the
    // save for TIMING.autosaveMs (spec §7.1).
    onChange(text) {
      client.updateFile({ path: mainFile, text });
      status.setText(text);
      status.setSave('');
      scheduler.schedule();
      autosave.change(text);
    },
    onCursor: (line, col) => status.setCursor(line, col),
  });
  const diagnostics = summary && list ? mountDiagnostics(summary, list, d => editor.goTo(d.line, d.col)) : null;
  const scheduler = createCompileScheduler({
    debounceMs: TIMING.compileDebounceMs,
    run: () => client.compile(mainFile).catch((err: unknown) => {
      showMessage(MSG.engineFailed);
      throw err;
    }),
    onResult(result) {
      // Warnings never hide the preview; after errors the last good pages stay (spec §6.6, §6.7).
      view.show(result).catch(() => showMessage(MSG.engineFailed));
      diagnostics?.show(result.diagnostics);
      editor.setDiagnostics(result.diagnostics.filter(d => !d.package && d.path === mainFile));
      status.setCompileMs(result.ms);
    },
  });

  // PDF of the main file, downloaded as <project-slug>.pdf (spec §6.8). A document with errors gives
  // no PDF, and the message names the first error.
  const exportPdf = async () => {
    if (framed) return;
    try {
      const bytes = await client.exportPdf(mainFile);
      downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${slugify(project.name)}.pdf`);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : MSG.engineFailed);
    }
  };
  const exportDialog = mountExportDialog(ui.dockActions, { onPdf: () => void exportPdf() });
  if (framed) exportDialog.disable();

  status.setText(mainText);
  client.ready.then(v => status.setTypst(v.typstVersion), () => showMessage(MSG.engineFailed));
  client.openProject({ mainFile, files: await engineFilesOf(project.files) });
  scheduler.schedule(true);

  // Mod+Enter compiles now, Mod+S saves now and compiles, Mod+Shift+E exports a PDF (spec §9.6). The
  // capture phase runs before CodeMirror, whose default keymap would insert a blank line, and before
  // the browser's own shortcuts.
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (e.shiftKey && key === 'e') {
      e.preventDefault();
      e.stopPropagation();
      void exportPdf();
      return;
    }
    if (e.shiftKey || (key !== 'enter' && key !== 's')) return;
    e.preventDefault();
    e.stopPropagation();
    if (key === 's') void autosave.flush();
    scheduler.schedule(true);
  }, true);
  // A pending save is written when the page is hidden, which is the last reliable moment.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void autosave.flush();
  });
}

// e2e tests that open their own documents wait for `booted`, so startup can't replace them.
const booted = layout && preview ? boot(layout, preview, engine).catch(() => showMessage(MSG.engineFailed)) : Promise.resolve();
exposeTestHook({ booted });
