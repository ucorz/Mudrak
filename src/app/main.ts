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
import { createEngineClient } from '../engine/client';
import { createCompileScheduler } from '../engine/scheduler';
import { mountChrome } from './chrome';
import { mountDiagnostics } from './diagnostics-view';
import { createEditor } from './editor/editor';
import { mountLayout } from './layout';
import { setMessageElement, showMessage } from './message';
import { mountPreview } from './preview/preview';
import { safeStore } from './settings';
import { mountStatus } from './status';
import { exposeTestHook } from './test-hook';

// The editor starts with this until M1-T10 opens the Academic Paper template from project storage.
const STARTER = '= Mudrak\n\nWrite Typst in the editor and the preview follows as you type.\n';
const MAIN_FILE = 'main.typ';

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

if (layout && preview) {
  const status = mountStatus(layout.status);
  const summary = document.getElementById('diagnostics-summary');
  const list = document.getElementById('diagnostics');
  const editor = createEditor(layout.editor, {
    doc: STARTER,
    // Each edit reaches the engine at once; the compile waits for the debounce (spec §6.5).
    onChange(text) {
      engine.updateFile({ path: MAIN_FILE, text });
      status.setText(text);
      scheduler.schedule();
    },
    onCursor: (line, col) => status.setCursor(line, col),
  });
  const diagnostics = summary && list ? mountDiagnostics(summary, list, d => editor.goTo(d.line, d.col)) : null;
  const scheduler = createCompileScheduler({
    debounceMs: TIMING.compileDebounceMs,
    run: () => engine.compile(MAIN_FILE).catch((err: unknown) => {
      showMessage(MSG.engineFailed);
      throw err;
    }),
    onResult(result) {
      // Warnings never hide the preview; after errors the last good pages stay (spec §6.6, §6.7).
      preview.show(result).catch(() => showMessage(MSG.engineFailed));
      diagnostics?.show(result.diagnostics);
      editor.setDiagnostics(result.diagnostics.filter(d => !d.package && d.path === MAIN_FILE));
      status.setCompileMs(result.ms);
    },
  });

  status.setText(STARTER);
  engine.ready.then(v => status.setTypst(v.typstVersion), () => showMessage(MSG.engineFailed));
  engine.openProject({ mainFile: MAIN_FILE, files: [{ path: MAIN_FILE, text: STARTER }] });
  scheduler.schedule(true);

  // Mod+Enter compiles now (spec §9.6). The capture phase runs before CodeMirror, whose default
  // keymap would insert a blank line.
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    scheduler.schedule(true);
  }, true);
}
