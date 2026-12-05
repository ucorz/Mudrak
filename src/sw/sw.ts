/// <reference lib="webworker" />
import { TIMING } from '../core/constants';
import { cacheNamesFor, cachesToDelete, classifyRequest, PRECACHE_REQUEST, usableNavigation, type CacheIds, type CacheLists } from './sw-logic';

// The service worker (spec §8.1). This task precaches the app shell and serves navigations and
// shell files; engine, font and other requests go to the network untouched until M3-T01. It never
// adds headers (no COOP or COEP), so Google sign-in popups keep working.

declare const self: ServiceWorkerGlobalScope & { __LISTS__: CacheLists; __IDS__: CacheIds };

// Replaced with JSON at build time by swPlugin (scripts/vite-plugins.ts).
const lists = self.__LISTS__;
const names = cacheNamesFor(self.__IDS__);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(names.shell).then(cache => cache.addAll(lists.shell.map(url => new Request(url, PRECACHE_REQUEST)))));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(cachesToDelete(keys, Object.values(names)).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Matched by path: the copy precached at install carries no Origin header, so `Vary: Origin` (sent by
// some servers) would otherwise hide it from a module script's request.
const fromShell = async (request: Request | string) => {
  const cache = await caches.open(names.shell);
  return cache.match(request, { ignoreSearch: true, ignoreVary: true });
};

// Network first with a timeout; offline, slow or failing, the cached copy of the page, then the app
// itself. Responses aren't stored: the copy cached at install belongs with this worker's scripts.
async function navigation(request: Request): Promise<Response> {
  const network = fetch(request);
  network.catch(() => undefined);
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), TIMING.navigationTimeoutMs));
  let answer: Response | null = null;
  try {
    answer = await Promise.race([network, timeout]);
  } catch {
    // Offline: the cached page below.
  }
  if (answer && usableNavigation(answer.status)) return answer;
  return (await fromShell(request)) ?? (await fromShell(self.registration.scope)) ?? answer ?? network;
}

async function shellFile(request: Request): Promise<Response> {
  const cached = await fromShell(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    void caches.open(names.shell).then(cache => cache.put(request, copy));
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const kind = classifyRequest({ url: request.url, method: request.method, mode: request.mode }, self.registration.scope, lists);
  if (kind === 'navigation') event.respondWith(navigation(request));
  else if (kind === 'shell') event.respondWith(shellFile(request));
});

self.addEventListener('message', event => {
  if ((event.data as { type?: unknown } | null)?.type === 'skipWaiting') void self.skipWaiting();
});
