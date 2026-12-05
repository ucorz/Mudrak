import { CACHE_PREFIX } from '../core/constants';

// The service worker's decisions, kept pure so they can be tested (spec §8.1). Bundled into sw.js;
// M3-T01 adds the engine and font caches' strategies.

export interface CacheLists { shell: string[]; engine: string[]; fonts: string[] }   // URL paths under BASE_PATH
export interface CacheIds { buildId: string; engineId: string; fontsId: string }
export type RequestKind = 'navigation' | 'shell' | 'engine' | 'fonts' | 'pass';

export function cacheNamesFor(ids: CacheIds): { shell: string; engine: string; fonts: string } {
  return { shell: `${CACHE_PREFIX}shell-${ids.buildId}`, engine: `${CACHE_PREFIX}engine-${ids.engineId}`, fonts: `${CACHE_PREFIX}fonts-${ids.fontsId}` };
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
  return 'pass';
}

// The precache bypasses the HTTP cache: GitHub Pages lets browsers keep a file for 10 minutes, and a
// new worker that cached the old index.html would point it at scripts the server no longer has.
export const PRECACHE_REQUEST: RequestInit = { cache: 'reload' };

// A server error answers a navigation worse than the cached app does.
export function usableNavigation(status: number): boolean {
  return status < 500;
}
