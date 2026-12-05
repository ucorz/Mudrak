import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import './shell.css';
import compilerWasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import rendererWasmUrl from '@myriaddreamin/typst-ts-renderer/wasm?url';
import { createEngineClient } from '../engine/client';
import { mountChrome } from './chrome';
import { mountLayout } from './layout';
import { setMessageElement } from './message';
import { safeStore } from './settings';
import { exposeTestHook } from './test-hook';

document.documentElement.dataset.app = 'mudrak';
mountChrome(document, safeStore());
const root = document.getElementById('app');
if (root) {
  const layout = mountLayout(root);
  setMessageElement(layout.dockMessage);
}

// The worker resolves font URLs against the manifest URL, so every URL it gets is absolute.
const absolute = (path: string) => new URL(path, document.baseURI).href;
const engine = createEngineClient({
  compilerWasmUrl: absolute(compilerWasmUrl),
  rendererWasmUrl: absolute(rendererWasmUrl),
  fontManifestUrl: absolute(`${import.meta.env.BASE_URL}fonts/manifest.json`),
});
exposeTestHook({ engine });
