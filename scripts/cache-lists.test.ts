import { describe, expect, it } from 'vitest';
import { listId, splitCacheLists } from './cache-lists';

describe('splitCacheLists', () => {
  it('sorts dist files into the shell, engine, font and tool caches', () => {
    const files = [
      'index.html', '404.html', 'assets/a-1.js', 'assets/a-1.js.map', 'assets/typst_ts_web_compiler_bg-x.wasm',
      'assets/typst_ts_renderer_bg-r.wasm', 'assets/typstyle_wasm_bg-y.wasm',
      'fonts/manifest.json', 'fonts/NewCM10-Regular.otf', 'fonts/LICENSES/OFL.txt', 'font-packs/NotoColorEmoji.ttf',
      'sw.js', 'templates/index.json',
    ];
    expect(splitCacheLists(files, '/Mudrak/')).toEqual({
      shell: ['/Mudrak/', '/Mudrak/404.html', '/Mudrak/assets/a-1.js', '/Mudrak/index.html', '/Mudrak/templates/index.json'],
      engine: ['/Mudrak/assets/typst_ts_renderer_bg-r.wasm', '/Mudrak/assets/typst_ts_web_compiler_bg-x.wasm'],
      fonts: ['/Mudrak/fonts/NewCM10-Regular.otf', '/Mudrak/fonts/manifest.json'],
      tools: ['/Mudrak/assets/typstyle_wasm_bg-y.wasm'],
    });
  });

  it('skips the sitemap, social image, PNG brand files and the third-party licence texts, and removes duplicates', () => {
    const lists = splitCacheLists(['sitemap.xml', 'og-image.png', 'brand/ucorz.png', 'brand/ucorz.svg', 'index.html', 'index.html', 'LICENSES/third-party.txt'], '/');
    expect(lists).toEqual({ shell: ['/', '/brand/ucorz.svg', '/index.html'], engine: [], fonts: [], tools: [] });
  });
});

describe('listId', () => {
  const entries = [{ url: '/a.js', hash: 'aa' }, { url: '/b.js', hash: 'bb' }];

  it('is 10 lowercase hex characters', () => {
    expect(listId(entries)).toMatch(/^[0-9a-f]{10}$/);
  });

  it('does not depend on entry order', () => {
    expect(listId([...entries].reverse())).toBe(listId(entries));
  });

  it('changes when one hash changes', () => {
    expect(listId([{ url: '/a.js', hash: 'aa' }, { url: '/b.js', hash: 'bc' }])).not.toBe(listId(entries));
  });

  const idsOf = (hashes: Record<string, string>) => {
    const lists = splitCacheLists(Object.keys(hashes), '/Mudrak/');
    const ids = (urls: string[]) => listId(urls.map(url => ({ url, hash: hashes[url === '/Mudrak/' ? 'index.html' : url.slice('/Mudrak/'.length)] ?? '' })));
    return { buildId: ids(lists.shell), engineId: ids(lists.engine), fontsId: ids(lists.fonts), toolsId: ids(lists.tools) };
  };
  const before = {
    'index.html': 'h1', 'assets/main-1.js': 'j1', 'assets/typst_ts_web_compiler_bg-x.wasm': 'w1', 'assets/typstyle_wasm_bg-y.wasm': 't1',
    'fonts/manifest.json': 'm1', 'fonts/a.otf': 'f1',
  };

  // An app deploy must not make every visitor download the engine, fonts and tools again (spec §8.1).
  it('only the shell id changes when only app code changes', () => {
    const [a, b] = [idsOf(before), idsOf({ ...before, 'assets/main-1.js': 'j2' })];
    expect(b.buildId).not.toBe(a.buildId);
    expect(b.engineId).toBe(a.engineId);
    expect(b.fontsId).toBe(a.fontsId);
    expect(b.toolsId).toBe(a.toolsId);
  });

  // A formatter update must not make every visitor download the 11 MB engine again.
  it('only the tools id changes when only a tool changes', () => {
    const [a, b] = [idsOf(before), idsOf({ ...before, 'assets/typstyle_wasm_bg-y.wasm': 't2' })];
    expect(b.toolsId).not.toBe(a.toolsId);
    expect(b.engineId).toBe(a.engineId);
    expect(b.buildId).toBe(a.buildId);
  });
});
