/// <reference lib="webworker" />
import { TIMING } from '../core/constants';
import {
  answerFor, cacheNameFor, cacheNamesFor, cachesToDelete, classifyRequest, MISS_REQUEST, missingUrls, PRECACHE_REQUEST,
  usableNavigation, type CacheIds, type CacheLists, type SwMessage, type SwReply,
} from './sw-logic';

// The service worker (spec §8.1). It precaches the app shell and serves navigations network-first and
// shell files cache-first. Engine, font and tool files come from their caches once there; until then
// they go to the network untouched, and the page's warm-up request fills those caches. It never adds headers
// (no COOP or COEP), so Google sign-in popups keep working.

declare const self: ServiceWorkerGlobalScope & { __LISTS__: CacheLists; __IDS__: CacheIds };

// Replaced with JSON at build time by swPlugin (scripts/vite-plugins.ts).
const lists = self.__LISTS__;
const names = cacheNamesFor(self.__IDS__);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(names.shell).then(cache => cache.addAll(lists.shell.map(url => new Request(url, PRECACHE_REQUEST)))));
});

// The cached paths are read again on activation: while this worker waited, the old one may have
// stored files under the same cache names.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(cachesToDelete(keys, Object.values(names)).map(key => caches.delete(key))))
      .then(readHeld)
      .then(() => self.clients.claim()),
  );
});

// Matched by path: the copy precached at install carries no Origin header, so `Vary: Origin` (sent by
// some servers) would otherwise hide it from a module script's request.
const fromCache = async (name: string, request: Request | string) => {
  const cache = await caches.open(name);
  return cache.match(request, { ignoreSearch: true, ignoreVary: true });
};
const fromShell = (request: Request | string) => fromCache(names.shell, request);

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

// Shell files are precached at install, so a miss is rare and small; it is stored on the way through.
// A miss asks the server whether the browser's copy is current (MISS_REQUEST).
async function cacheFirst(event: FetchEvent, name: string): Promise<Response> {
  const { request } = event;
  const cached = await fromCache(name, request);
  if (cached) return cached;
  const response = await fetch(request, MISS_REQUEST);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(name).then(cache => cache.put(request, copy)).catch(() => undefined));
  }
  return response;
}

// The paths the engine, font and tool caches hold, read when the worker starts and updated by the warm-up,
// so a fetch is answered from the cache or left to the network without waiting (answerFor). If the
// caches can't be read, everything goes to the network, as before there were caches.
const pathsIn = async (name: string) => new Set((await (await caches.open(name)).keys()).map(r => new URL(r.url).pathname));
const held = new Map<string, Set<string>>();
async function readHeld(): Promise<void> {
  await Promise.all([names.engine, names.fonts, names.tools].map(async name => {
    held.set(name, await pathsIn(name).catch(() => new Set<string>()));
  }));
}
const heldReady = readHeld();

// A file the cache holds, or one asked for before the worker has read its caches. Only an eviction
// or that early request reaches the network here, through the worker.
async function fromLazyCache(request: Request, name: string): Promise<Response> {
  await heldReady;
  return (await fromCache(name, request)) ?? fetch(request);
}

// The warm-up's download in progress, by path. A page asking for the same file cancels it: two
// requests sharing one HTTP-cache entry fail together in Chromium when the entry can't be written
// (net::ERR_CACHE_WRITE_FAILURE; a 30 MB file in a private window's memory cache), and the page's
// request matters more.
const downloading = new Map<string, AbortController>();

// A newer version is installed and waiting. A new version can't take over while this one has work
// in progress (a warm-up's waitUntil), so Reload on the update message would wait for the whole
// warm-up, or in Firefox never happen; the warm-up stops instead, and the new version fills its own
// caches. Read fresh each time, not kept as a flag: once the new version is active, nothing waits.
const superseded = () => self.registration.waiting !== null;
const watchInstall = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', () => {
  if (worker.state !== 'installed' || !superseded()) return;
  again = false;
  for (const abort of downloading.values()) abort.abort();
});
self.registration.addEventListener('updatefound', () => watchInstall(self.registration.installing));
// A worker that restarted while a newer one was installing missed its updatefound.
watchInstall(self.registration.installing);

// Fetches what the engine, font and tool caches lack, one file at a time, engine first, while the page
// already has its engine: the browser's HTTP cache usually still holds the files the page just
// fetched. A browser may stop the worker during a long download; what was stored stays, and the
// next warm-up fetches the rest.
async function warmUp(report: (reply: SwReply) => void): Promise<void> {
  await heldReady;
  const total = lists.engine.length + lists.fonts.length + lists.tools.length;
  const todo: { name: string; url: string }[] = [];
  for (const [name, list] of [[names.engine, lists.engine], [names.fonts, lists.fonts], [names.tools, lists.tools]] as const) {
    const cached = await pathsIn(name);
    held.set(name, cached);
    todo.push(...missingUrls(list, cached).map(url => ({ name, url })));
  }
  let done = total - todo.length;
  report({ type: 'warmProgress', done, total });
  for (const { name, url } of todo) {
    if (superseded()) return;
    const abort = new AbortController();
    downloading.set(url, abort);
    try {
      const response = await fetch(url, { ...MISS_REQUEST, signal: abort.signal });
      if (response.ok) {
        await (await caches.open(name)).put(url, response);
        held.get(name)?.add(url);
        done += 1;
      }
    } catch {
      // Offline, cut off, or given up for a page that wants the file: the next warm-up tries again.
    } finally {
      downloading.delete(url);
    }
    report({ type: 'warmProgress', done, total });
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const kind = classifyRequest({ url: request.url, method: request.method, mode: request.mode }, self.registration.scope, lists);
  if (kind === 'navigation') {
    event.respondWith(navigation(request));
    return;
  }
  const name = cacheNameFor(kind, names);
  if (!name) return;
  if (kind === 'shell') {
    event.respondWith(cacheFirst(event, name));
    return;
  }
  const path = new URL(request.url).pathname;
  if (answerFor(path, held.get(name) ?? null) === 'network') downloading.get(path)?.abort();
  else event.respondWith(fromLazyCache(request, name));
});

// One warm-up at a time. Every page that asks gets its progress, and a request while one runs makes
// it go round once more at the end, which fetches any file it gave up for a page.
let warming: Promise<void> | null = null;
let again = false;
let lastReply: SwReply | null = null;
const askers = new Set<Client | ServiceWorker | MessagePort>();
const report = (reply: SwReply) => {
  lastReply = reply;
  for (const asker of askers) asker.postMessage(reply);
};

self.addEventListener('message', event => {
  const message = event.data as SwMessage | null;
  if (message?.type === 'skipWaiting') void self.skipWaiting();
  if (message?.type === 'warmOffline' && !superseded()) {
    if (event.source) askers.add(event.source);
    if (warming) {
      // A page that joins hears where the warm-up is now, not only after the next file.
      again = true;
      if (lastReply) event.source?.postMessage(lastReply);
    } else {
      warming = (async () => {
        do {
          again = false;
          await warmUp(report);
        } while (again);
      })().finally(() => {
        warming = null;
        lastReply = null;
        askers.clear();
      });
    }
    event.waitUntil(warming);
  }
});
