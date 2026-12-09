import { CACHE_PREFIX } from '../core/constants';

// The service worker's decisions, kept pure so they can be tested (spec §8.1). Bundled into sw.js.

// `tools` holds the WASM of lazily loaded tools such as the formatter, apart from the engine, so a
// tool update doesn't download the engine again (DECISIONS.md, M4-C1).
export interface CacheLists { shell: string[]; engine: string[]; fonts: string[]; tools: string[] }   // URL paths under BASE_PATH
export interface CacheIds { buildId: string; engineId: string; fontsId: string; toolsId: string }
export type RequestKind = 'navigation' | 'shell' | 'engine' | 'fonts' | 'tools' | 'pass';
export type SwMessage = { type: 'skipWaiting' } | { type: 'warmOffline' };
export type SwReply = { type: 'warmProgress'; done: number; total: number };

// How the worker answers a request for an engine or font file. Browsers stop a worker whose event
// runs too long (about a minute in Firefox, five in Chromium), which would cut a slow download
// streamed through it, so a file the cache doesn't hold goes to the network without the worker
// ('network'); the warm-up stores it later. `cached` is null until the worker has read the cache.
export function answerFor(path: string, cached: Set<string> | null): 'cache' | 'network' | 'look' {
  if (!cached) return 'look';
  return cached.has(path) ? 'cache' : 'network';
}

export function missingUrls(list: string[], cached: Set<string>): string[] {
  return list.filter(url => !cached.has(url));
}

export function cacheNamesFor(ids: CacheIds): { shell: string; engine: string; fonts: string; tools: string } {
  return {
    shell: `${CACHE_PREFIX}shell-${ids.buildId}`, engine: `${CACHE_PREFIX}engine-${ids.engineId}`,
    fonts: `${CACHE_PREFIX}fonts-${ids.fontsId}`, tools: `${CACHE_PREFIX}tools-${ids.toolsId}`,
  };
}

// The cache a cache-first file is served from. Navigations are network-first and have no cache of their
// own; anything else isn't the worker's to answer.
export function cacheNameFor(kind: RequestKind, names: ReturnType<typeof cacheNamesFor>): string | null {
  return kind === 'navigation' || kind === 'pass' ? null : names[kind];
}

// Only Mudrak's own caches are ever deleted: other apps on the same origin keep theirs.
export function cachesToDelete(existing: string[], current: string[]): string[] {
  return existing.filter(name => name.startsWith(CACHE_PREFIX) && !current.includes(name));
}

// Same-origin GETs inside the scope only; everything else passes through untouched. Files are matched
// by path, so a query string (such as ?e2e=1) doesn't hide a cached file.
export function classifyRequest(req: { url: string; method: string; mode: string }, scope: string, lists: CacheLists): RequestKind {
  if (req.method !== 'GET') return 'pass';
  let url: URL;
  let root: URL;
  try {
    url = new URL(req.url);
    root = new URL(scope);
  } catch {
    return 'pass';
  }
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return 'pass';
  if (req.mode === 'navigate') return 'navigation';
  if (lists.shell.includes(url.pathname)) return 'shell';
  if (lists.engine.includes(url.pathname)) return 'engine';
  if (lists.fonts.includes(url.pathname)) return 'fonts';
  if (lists.tools.includes(url.pathname)) return 'tools';
  return 'pass';
}

// The precache bypasses the HTTP cache: GitHub Pages lets browsers keep a file for 10 minutes, and a
// new worker that cached the old index.html would point it at scripts the server no longer has.
export const PRECACHE_REQUEST: RequestInit = { cache: 'reload' };

// A cache-first miss asks the server whether the browser's copy is current (a 304 costs a few hundred
// bytes): font files keep their names across versions, and a stale copy stored in a new font cache
// would stay there until the next font change.
export const MISS_REQUEST: RequestInit = { cache: 'no-cache' };

// A server error answers a navigation worse than the cached app does.
export function usableNavigation(status: number): boolean {
  return status < 500;
}
