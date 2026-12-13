// Checks the production build in dist/ (index §3.3, spec §3 and §12.2): size budgets, base-path URLs,
// the exact CSP, no inline scripts or handlers, and the service worker's cache lists.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { FONT_FILES } from '../src/core/constants.ts';

const DIST = 'dist';
const BASE = (() => {
  const base = process.env.BASE_PATH ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
})();
const KB = 1024;
// Initial JS: 150 KB until 2026-12-09, raised to 155 KB by the owner after M4 moved its dialogs out
// of the first download (DECISIONS.md, M4-B1).
const BUDGET = { initialJs: 155 * KB, lazyChunk: 80 * KB, worker: 120 * KB, css: 30 * KB, sw: 6 * KB, wasmRatio: 1.1 };
// Spec §12.2's policy, its lines joined on single spaces (a copy, independent of the build plugin).
const POLICY = [
  "default-src 'self';",
  "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client;",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;",
  "img-src 'self' data: blob:;",
  "font-src 'self';",
  "connect-src 'self' https://packages.typst.org https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com/gsi/;",
  'frame-src https://accounts.google.com/gsi/;',
  "worker-src 'self';",
  "manifest-src 'self';",
  "object-src 'none';",
  "base-uri 'none';",
  "form-action 'none'",
].join(' ');

// The static site pages (M6-T01, terms M6-H2): their own stricter policy, and no script at all.
const SITE_PAGES = ['about.html', 'privacy.html', 'terms.html'];
const SITE_POLICY = "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'";

const problems = [];
const fail = message => problems.push(message);
const gz = file => gzipSync(readFileSync(join(DIST, file)), { level: 9 }).length;
// A tag with its attributes, where a quoted value may contain '>'.
const TAG = /<[a-z](?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const SRC = /(?:^|\s)src\s*=/i;
const kb = bytes => `${(bytes / KB).toFixed(1)} KB`;

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('check-dist: dist/index.html is missing; run npm run build first');
  process.exit(1);
}
const files = (function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [relative(DIST, full).split(sep).join('/')];
  });
})(DIST);

// HTML: the CSP comes first and is exact, no inline script (one JSON-LD data block is allowed in
// index.html; the site pages have no script at all), no on* handler attribute, and every local URL
// stays under the base path: a root-relative one starts with it, and a relative one doesn't climb out.
const htmlFiles = files.filter(f => /^[^/]+\.html$/.test(f));
for (const file of htmlFiles) {
  const html = readFileSync(join(DIST, file), 'utf8');
  const site = SITE_PAGES.includes(file);
  const first = /<head>\s*(<[^>]+>)/i.exec(html)?.[1] ?? '';
  if (!/^<meta http-equiv="Content-Security-Policy"/i.test(first)) fail(`${file}: the CSP meta is not the first element in <head>`);
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i.exec(html)?.[1];
  if (csp !== (site ? SITE_POLICY : POLICY)) fail(`${file}: the CSP differs from ${site ? 'the site pages\' policy (M6-T01)' : 'spec §12.2'}:\n  ${csp}`);
  let dataBlocks = 0;
  for (const [tag] of html.matchAll(TAG)) {
    if (!/^<script\b/i.test(tag)) continue;
    if (site) {
      fail(`${file}: a site page has a script: ${tag.slice(0, 80)}`);
      continue;
    }
    const attrs = tag.slice('<script'.length, -1);
    if (SRC.test(attrs)) continue;
    if (/\stype=["']application\/ld\+json["']/.test(attrs) && file === 'index.html' && ++dataBlocks === 1) continue;
    fail(`${file}: inline ${tag.slice(0, 80)}`);
  }
  for (const [tag] of html.matchAll(TAG)) {
    if (/\son[a-z]+\s*=/i.test(tag)) fail(`${file}: event handler attribute in ${tag.slice(0, 80)}`);
    for (const [, url] of tag.matchAll(/\b(?:src|href)="([^"]*)"/g)) {
      if (/^(?:[a-z]+:|#|$)/i.test(url)) continue;
      // Resolved against the page's own address, so `./../x` and `a/../../x` can't climb out either.
      if (!new URL(url, `https://site.invalid${BASE}${file}`).pathname.startsWith(BASE)) fail(`${file}: ${url} is outside BASE_PATH ${BASE}`);
    }
  }
}

// The site pages Google's Branding page links (spec §10, §18; terms M6-H2): all three exist, about.html
// opens the app and links the other two, and each of those links back.
const LINKS = {
  'about.html': ['./', 'privacy.html', 'terms.html', 'LICENSES/third-party.txt'],
  'privacy.html': ['./', 'about.html', 'terms.html'],
  'terms.html': ['./', 'about.html', 'privacy.html'],
};
// The bundled packages' licence texts ship with the site (review M6-R), linked from about.html.
if (!files.includes('LICENSES/third-party.txt')) fail('LICENSES/third-party.txt is missing; run npm run notices');
for (const [page, targets] of Object.entries(LINKS)) {
  if (!files.includes(page)) {
    fail(`${page} is missing`);
    continue;
  }
  const html = readFileSync(join(DIST, page), 'utf8');
  for (const target of targets) if (!html.includes(`href="${target}"`)) fail(`${page}: no link to ${target}`);
}
// The social image (M6-T01): a PNG of 1200 × 630, its size read from the IHDR chunk.
if (!files.includes('og-image.png')) {
  fail('og-image.png is missing');
} else {
  const png = readFileSync(join(DIST, 'og-image.png'));
  const size = png.length >= 24 && png.toString('latin1', 12, 16) === 'IHDR' ? [png.readUInt32BE(16), png.readUInt32BE(20)] : null;
  if (!size || size[0] !== 1200 || size[1] !== 630) fail(`og-image.png is ${size ? size.join(' × ') : 'not a PNG'}, not 1200 × 630`);
}

// CSS: url() paths from the root must be under the base path.
for (const file of files.filter(f => f.endsWith('.css'))) {
  const css = readFileSync(join(DIST, file), 'utf8');
  for (const [, url] of css.matchAll(/url\(\s*["']?(\/[^"')\s]+)/g)) {
    if (!url.startsWith(BASE)) fail(`${file}: url(${url}) is outside BASE_PATH ${BASE}`);
  }
}

// JS: root-relative asset URLs in the bundles must also be under the base path.
const jsFiles = files.filter(f => f.startsWith('assets/') && f.endsWith('.js'));
for (const file of jsFiles) {
  const code = readFileSync(join(DIST, file), 'utf8');
  for (const [, url] of code.matchAll(/["'`](\/[\w./-]+\.(?:js|css|wasm|json|svg|png|ico|otf|ttf|woff2?|webmanifest|typ|bib))["'`]/g)) {
    if (!url.startsWith(BASE)) fail(`${file}: asset URL ${url} is outside BASE_PATH ${BASE}`);
  }
}

// Budgets. Initial JS: the page's module scripts and everything they import statically. The worker:
// engine.worker and everything it imports. Every other script is a lazy chunk.
const importsOf = (file, dynamic) => {
  const code = readFileSync(join(DIST, file), 'utf8');
  const pattern = dynamic ? /\bimport\s*\(\s*["'`]\.\/([\w.-]+\.js)["'`]\s*\)/g : /(?:\bfrom|\bimport)\s*["'`]\.\/([\w.-]+\.js)["'`]/g;
  return [...code.matchAll(pattern)].map(m => `assets/${m[1]}`);
};
const closure = (roots, dynamic) => {
  const seen = new Set();
  const visit = file => {
    if (seen.has(file) || !existsSync(join(DIST, file))) return;
    seen.add(file);
    for (const next of importsOf(file, false)) visit(next);
    if (dynamic) for (const next of importsOf(file, true)) visit(next);
  };
  roots.forEach(visit);
  return seen;
};
const index = readFileSync(join(DIST, 'index.html'), 'utf8');
const entries = [...index.matchAll(/<script type="module"[^>]*\bsrc="([^"]+)"/g)].map(m => m[1].slice(BASE.length));
const initial = closure(entries, false);
const worker = closure(jsFiles.filter(f => f.startsWith('assets/engine.worker-')), true);
const sum = set => [...set].reduce((total, f) => total + gz(f), 0);
const initialSize = sum(initial);
const workerSize = sum(worker);
if (entries.length === 0) fail('index.html has no module script');
// The formatter loads on first use (M4-T05): none of its code is in the first download.
for (const file of initial) if (/typstyle/.test(file) || readFileSync(join(DIST, file), 'utf8').includes('__wbg_set_wasm')) fail(`initial JS: ${file} holds the formatter`);
// So does a live folder's store (M4-T09); only the folder store writes files (`createWritable`).
for (const file of initial) if (readFileSync(join(DIST, file), 'utf8').includes('createWritable')) fail(`initial JS: ${file} holds the live-folder store`);
if (initialSize > BUDGET.initialJs) fail(`initial JS is ${kb(initialSize)}, over ${kb(BUDGET.initialJs)}`);
if (workerSize > BUDGET.worker) fail(`the engine worker JS is ${kb(workerSize)}, over ${kb(BUDGET.worker)}`);
let largestLazy = 0;
for (const file of jsFiles.filter(f => !initial.has(f) && !worker.has(f))) {
  const size = gz(file);
  largestLazy = Math.max(largestLazy, size);
  if (size > BUDGET.lazyChunk) fail(`lazy chunk ${file} is ${kb(size)}, over ${kb(BUDGET.lazyChunk)}`);
}
const cssSize = files.filter(f => f.endsWith('.css')).reduce((total, f) => total + gz(f), 0);
if (cssSize > BUDGET.css) fail(`CSS is ${kb(cssSize)}, over ${kb(BUDGET.css)}`);
const swSize = existsSync(join(DIST, 'sw.js')) ? gz('sw.js') : 0;
if (swSize === 0) fail('sw.js is missing');
if (swSize > BUDGET.sw) fail(`sw.js is ${kb(swSize)}, over ${kb(BUDGET.sw)}`);

const recorded = JSON.parse(readFileSync('scripts/engine-sizes.json', 'utf8'));
for (const [name, key] of [['typst_ts_web_compiler_bg', 'compiler'], ['typst_ts_renderer_bg', 'renderer']]) {
  const file = files.find(f => f.startsWith(`assets/${name}`) && f.endsWith('.wasm'));
  if (!file) {
    fail(`no ${name} WASM in dist/assets`);
    continue;
  }
  const size = gz(file);
  if (size > recorded[key].gzip * BUDGET.wasmRatio) fail(`${file} is ${kb(size)} gzip, over 110 % of the recorded ${kb(recorded[key].gzip)}`);
}

// The shell list built into sw.js: every URL exists, and none is WASM or a font.
const sw = existsSync(join(DIST, 'sw.js')) ? readFileSync(join(DIST, 'sw.js'), 'utf8') : '';
const listsJson = /\{"shell":\[[^\]]*\],"engine":\[[^\]]*\],"fonts":\[[^\]]*\],"tools":\[[^\]]*\]\}/.exec(sw)?.[0];
if (!listsJson) {
  fail('sw.js has no cache lists');
} else {
  const { shell, engine, fonts, tools } = JSON.parse(listsJson);
  // The engine and font caches hold exactly the two WASM files and the default fonts with their
  // manifest (spec §8.1), the tools cache only other WASM, and every URL the warm-up fetches exists.
  for (const url of [...engine, ...fonts, ...tools]) {
    if (!url.startsWith(BASE) || !files.includes(url.slice(BASE.length))) fail(`cache lists: ${url} is not in dist/`);
  }
  const one = re => engine.filter(url => re.test(url.slice(BASE.length))).length === 1;
  const both = one(/^assets\/typst_ts_web_compiler_bg-[^/]+\.wasm$/) && one(/^assets\/typst_ts_renderer_bg-[^/]+\.wasm$/);
  if (engine.length !== 2 || !both) fail(`engine list: expected one compiler and one renderer WASM, got ${JSON.stringify(engine)}`);
  const expectedFonts = [...FONT_FILES.map(file => `${BASE}fonts/${file}`), `${BASE}fonts/manifest.json`].sort();
  if (JSON.stringify([...fonts].sort()) !== JSON.stringify(expectedFonts)) fail(`fonts list: expected the ${FONT_FILES.length} default fonts and fonts/manifest.json, got ${JSON.stringify(fonts)}`);
  for (const url of tools) if (!url.endsWith('.wasm') || /\/typst_ts_[^/]*$/.test(url)) fail(`tools list: ${url} is not a tool's WASM`);
  if (!tools.some(url => /\/typstyle_wasm_bg-[^/]+\.wasm$/.test(url))) fail(`tools list: no formatter WASM (M4-T05), got ${JSON.stringify(tools)}`);
  // The other way round too: every built script, style and asset is in the shell, and every WASM in
  // the engine or tools list.
  for (const file of files.filter(f => f.startsWith('assets/') && !f.endsWith('.wasm') && !f.endsWith('.map'))) {
    if (!shell.includes(BASE + file)) fail(`shell list: ${file} is missing`);
  }
  for (const file of files.filter(f => f.endsWith('.wasm'))) {
    if (!engine.includes(BASE + file) && !tools.includes(BASE + file)) fail(`cache lists: ${file} is in neither the engine nor the tools list`);
  }
  for (const url of shell) {
    if (!url.startsWith(BASE)) fail(`shell list: ${url} is outside BASE_PATH`);
    const file = url === BASE ? 'index.html' : url.slice(BASE.length);
    if (!files.includes(file)) fail(`shell list: ${url} is not in dist/`);
    if (file.endsWith('.wasm') || /^(fonts|font-packs)\//.test(file)) fail(`shell list: ${url} belongs in the engine or font cache`);
  }
}

// The OS file handlers (spec §7.2, M4-T10): the installed app opens .typ and .zip files.
const appManifest = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'));
const handled = (appManifest.file_handlers ?? []).flatMap(handler => Object.values(handler.accept ?? {}).flat());
for (const ext of ['.typ', '.zip']) if (!handled.includes(ext)) fail(`manifest: file_handlers don't accept ${ext}`);

console.log(`initial JS ${kb(initialSize)} · worker JS ${kb(workerSize)} · largest lazy chunk ${kb(largestLazy)} · CSS ${kb(cssSize)} · sw.js ${kb(swSize)} (gzip)`);
if (problems.length > 0) {
  for (const problem of problems) console.error(`check-dist: ${problem}`);
  process.exit(1);
}
console.log('check-dist: ok');
