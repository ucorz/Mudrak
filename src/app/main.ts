import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import './shell.css';
import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/wasm?url';
import { MSG } from '../core/messages';
import { createEngineClient } from '../engine/client';
import { mountChrome } from './chrome';
import { mountLayout } from './layout';
import { setMessageElement, showMessage } from './message';
import { mountPreview } from './preview/preview';
import { safeStore } from './settings';
import { exposeTestHook } from './test-hook';

// The preview shows this until M1-T10 opens the Academic Paper template from project storage.
const STARTER = '= Mudrak\n\nWrite Typst in the editor and the preview follows as you type.\n';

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

if (preview) {
  engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text: STARTER }] });
  engine.compile('main.typ').then(result => preview.show(result)).catch(() => showMessage(MSG.engineFailed));
}
