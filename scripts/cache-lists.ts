import { createHash } from 'node:crypto';
import type { CacheLists } from '../src/sw/sw-logic';

// Build time: which emitted files each service-worker cache holds (spec §8.1). The shell cache never
// holds WASM or fonts, so an app deploy doesn't download the engine again.

const SKIPPED = [/^sw\.js$/, /\.map$/, /^sitemap\.xml$/, /^og-image\.png$/, /^font-packs\//, /^fonts\/LICENSES\//, /^brand\/[^/]+\.png$/];

export function splitCacheLists(files: string[], base: string): CacheLists {
  const root = base.endsWith('/') ? base : `${base}/`;
  const shell = new Set([root]);
  const engine = new Set<string>();
  const fonts = new Set<string>();
  for (const file of files) {
    const path = file.replace(/^\/+/, '');
    if (SKIPPED.some(rule => rule.test(path))) continue;
    const url = root + path;
    if (path.endsWith('.wasm')) engine.add(url);
    else if (path.startsWith('fonts/')) fonts.add(url);
    else shell.add(url);
  }
  const sorted = (set: Set<string>) => [...set].sort();
  return { shell: sorted(shell), engine: sorted(engine), fonts: sorted(fonts) };
}

// A cache's id: the first 10 hex characters of SHA-256 over its sorted `url:hash` lines, so it changes
// exactly when a file in that list changes.
export function listId(entries: { url: string; hash: string }[]): string {
  const lines = entries.map(e => `${e.url}:${e.hash}`).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 10);
}
