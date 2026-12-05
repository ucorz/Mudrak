import { describe, expect, it } from 'vitest';
import { cacheNamesFor, cachesToDelete, classifyRequest, PRECACHE_REQUEST, usableNavigation, type CacheLists } from './sw-logic';

const scope = 'https://ucorz.github.io/Mudrak/';
const lists: CacheLists = {
  shell: ['/Mudrak/', '/Mudrak/index.html', '/Mudrak/assets/index-1.js'],
  engine: ['/Mudrak/assets/typst_ts_web_compiler_bg-x.wasm'],
  fonts: ['/Mudrak/fonts/manifest.json'],
};
const get = (url: string, mode = 'cors') => ({ url, method: 'GET', mode });

describe('cache names', () => {
  it('names each cache after its list id', () => {
    expect(cacheNamesFor({ buildId: 'b', engineId: 'e', fontsId: 'f' })).toEqual({ shell: 'mudrak-shell-b', engine: 'mudrak-engine-e', fonts: 'mudrak-fonts-f' });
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

  it('knows engine and font files', () => {
    expect(classifyRequest(get(`${scope}assets/typst_ts_web_compiler_bg-x.wasm`), scope, lists)).toBe('engine');
    expect(classifyRequest(get(`${scope}fonts/manifest.json`), scope, lists)).toBe('fonts');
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
