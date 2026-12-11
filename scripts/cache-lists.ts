import { createHash } from 'node:crypto';
import type { CacheLists } from '../src/sw/sw-logic';

// Build time: which emitted files each service-worker cache holds (spec §8.1). The shell cache never
// holds WASM or fonts, so an app deploy doesn't download the engine again. The engine cache holds only
// typst.ts's WASM; any other WASM belongs to a lazily loaded tool (the formatter), cached on its own
// so a tool update doesn't download the engine again either.

const ENGINE_WASM = /(?:^|\/)typst_ts_[^/]*\.wasm$/;
const SKIPPED = [/^sw\.js$/, /\.map$/, /^sitemap\.xml$/, /^og-image\.png$/, /^font-packs\//, /^fonts\/LICENSES\//, /^LICENSES\/third-party\.txt$/, /^brand\/[^/]+\.png$/];

export function splitCacheLists(files: string[], base: string): CacheLists {
  const root = base.endsWith('/') ? base : `${base}/`;
  const shell = new Set([root]);
  const engine = new Set<string>();
  const fonts = new Set<string>();
  const tools = new Set<string>();
  for (const file of files) {
    const path = file.replace(/^\/+/, '');
    if (SKIPPED.some(rule => rule.test(path))) continue;
    const url = root + path;
    if (ENGINE_WASM.test(path)) engine.add(url);
    else if (path.endsWith('.wasm')) tools.add(url);
    else if (path.startsWith('fonts/')) fonts.add(url);
    else shell.add(url);
  }
  const sorted = (set: Set<string>) => [...set].sort();
  return { shell: sorted(shell), engine: sorted(engine), fonts: sorted(fonts), tools: sorted(tools) };
}

// A cache's id: the first 10 hex characters of SHA-256 over its sorted `url:hash` lines, so it changes
// exactly when a file in that list changes.
export function listId(entries: { url: string; hash: string }[]): string {
  const lines = entries.map(e => `${e.url}:${e.hash}`).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 10);
}
