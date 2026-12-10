import { describe, expect, it } from 'vitest';
import { answerFor, cacheNameFor, cacheNamesFor, cachesToDelete, classifyRequest, MISS_REQUEST, missingUrls, PRECACHE_REQUEST, usableNavigation, type CacheLists } from './sw-logic';

const scope = 'https://ucorz.github.io/Mudrak/';
const lists: CacheLists = {
  shell: ['/Mudrak/', '/Mudrak/index.html', '/Mudrak/assets/index-1.js'],
  engine: ['/Mudrak/assets/typst_ts_web_compiler_bg-x.wasm'],
  fonts: ['/Mudrak/fonts/manifest.json'],
  tools: ['/Mudrak/assets/typstyle_wasm_bg-y.wasm'],
};
const get = (url: string, mode = 'cors') => ({ url, method: 'GET', mode });

describe('cache names', () => {
  it('names each cache after its list id', () => {
    expect(cacheNamesFor({ buildId: 'b', engineId: 'e', fontsId: 'f', toolsId: 't' })).toEqual({
      shell: 'mudrak-shell-b', engine: 'mudrak-engine-e', fonts: 'mudrak-fonts-f', tools: 'mudrak-tools-t',
    });
  });

  it('deletes only old Mudrak caches', () => {
    expect(cachesToDelete(['mudrak-shell-a', 'mudrak-shell-b', 'gati-chitra-x', 'other'], ['mudrak-shell-b'])).toEqual(['mudrak-shell-a']);
  });
});

describe('classifyRequest', () => {
  it('answers navigations inside the scope', () => {
    expect(classifyRequest(get(scope, 'navigate'), scope, lists)).toBe('navigation');
  });

  it('answers files in the shell list', () => {
    expect(classifyRequest(get(`${scope}index.html`), scope, lists)).toBe('shell');
    expect(classifyRequest(get(`${scope}assets/index-1.js`), scope, lists)).toBe('shell');
  });

  it('knows engine, font and tool files', () => {
    expect(classifyRequest(get(`${scope}assets/typst_ts_web_compiler_bg-x.wasm`), scope, lists)).toBe('engine');
    expect(classifyRequest(get(`${scope}fonts/manifest.json`), scope, lists)).toBe('fonts');
    expect(classifyRequest(get(`${scope}assets/typstyle_wasm_bg-y.wasm`), scope, lists)).toBe('tools');
  });

  it('passes everything else through', () => {
    expect(classifyRequest(get('https://packages.typst.org/preview/index.json'), scope, lists)).toBe('pass');
    expect(classifyRequest(get('https://ucorz.github.io/other/x.js'), scope, lists)).toBe('pass');
    expect(classifyRequest(get('https://ucorz.github.io/other/', 'navigate'), scope, lists)).toBe('pass');
    expect(classifyRequest(get(`${scope}not-listed.js`), scope, lists)).toBe('pass');
    expect(classifyRequest({ url: `${scope}index.html`, method: 'POST', mode: 'cors' }, scope, lists)).toBe('pass');
  });

  it('ignores the query string when matching a list', () => {
    expect(classifyRequest(get(`${scope}index.html?e2e=1`), scope, lists)).toBe('shell');
  });
});

describe('freshness', () => {
  // GitHub Pages lets the browser keep files for 10 minutes; a new worker must not precache an old page.
  it('precaches past the HTTP cache', () => {
    expect(PRECACHE_REQUEST).toEqual({ cache: 'reload' });
  });

  it('serves the cached app instead of a server error', () => {
    expect(usableNavigation(200)).toBe(true);
    expect(usableNavigation(404)).toBe(true);
    expect(usableNavigation(500)).toBe(false);
    expect(usableNavigation(503)).toBe(false);
  });
});

// WebKit's HTTP cache won't keep the 30 MB compiler, so every visit downloaded it again: the engine
// and fonts must come from the worker's own caches, each from the cache named after its list.
describe('cache-first files', () => {
  const names = cacheNamesFor({ buildId: 'b', engineId: 'e', fontsId: 'f', toolsId: 't' });

  it('serves shell, engine, font and tool files from their own caches', () => {
    expect(cacheNameFor('shell', names)).toBe('mudrak-shell-b');
    expect(cacheNameFor('engine', names)).toBe('mudrak-engine-e');
    expect(cacheNameFor('fonts', names)).toBe('mudrak-fonts-f');
    expect(cacheNameFor('tools', names)).toBe('mudrak-tools-t');
  });

  it('leaves navigations and other requests to their own handling', () => {
    expect(cacheNameFor('navigation', names)).toBeNull();
    expect(cacheNameFor('pass', names)).toBeNull();
  });

  it('classifies a GET for engine and font files, and passes a POST', () => {
    const m3Lists: CacheLists = { shell: ['/Mudrak/index.html'], engine: ['/Mudrak/assets/c.wasm'], fonts: ['/Mudrak/fonts/x.otf'], tools: [] };
    expect(classifyRequest(get(`${scope}assets/c.wasm`), scope, m3Lists)).toBe('engine');
    expect(classifyRequest(get(`${scope}fonts/x.otf`), scope, m3Lists)).toBe('fonts');
    expect(classifyRequest({ url: `${scope}assets/c.wasm`, method: 'POST', mode: 'cors' }, scope, m3Lists)).toBe('pass');
  });

  // A file streamed through the worker is cut off when the browser stops the worker (after about a
  // minute in Firefox, five in Chromium), so on a slow line a miss must reach the network directly.
  it('answers from the cache only what it knows the cache holds', () => {
    const cached = new Set(['/Mudrak/assets/c.wasm']);
    expect(answerFor('/Mudrak/assets/c.wasm', cached)).toBe('cache');
    expect(answerFor('/Mudrak/fonts/x.otf', cached)).toBe('network');
    expect(answerFor('/Mudrak/assets/c.wasm', null)).toBe('look');
  });

  it('lists the files a warm-up still has to fetch, in list order', () => {
    expect(missingUrls(['/a', '/b', '/c'], new Set(['/b']))).toEqual(['/a', '/c']);
  });

  // Font files keep their names across versions, so a copy the browser kept for 10 minutes could be
  // stored for good in the cache of a newer font set; a miss asks the server instead.
  it('fills a miss with a revalidated copy', () => {
    expect(MISS_REQUEST).toEqual({ cache: 'no-cache' });
  });

  it('keeps the engine, font and tool caches when only the app changes', () => {
    const kept = ['mudrak-engine-e', 'mudrak-fonts-f', 'mudrak-tools-t'];
    expect(cachesToDelete(['mudrak-shell-a', ...kept], ['mudrak-shell-b', ...kept])).toEqual(['mudrak-shell-a']);
  });
});
