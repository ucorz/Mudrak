# Mudrak M3 (v0.3): Offline and Packages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax. Without skills, follow AGENTS.md §4. Read `AGENTS.md` and the index first.

**Goal:** After one visit, Mudrak works with the network off, including Typst Universe packages. Project fonts and optional font packs work. A runaway document can't freeze the app, and two crashed starts open safe mode.

**Architecture:** The service worker gets three caches (shell, engine, fonts) with content-based ids, plus a "warm offline" message. Packages are tarballs in IndexedDB. A custom typst.ts `PackageRegistry` in the worker serves them, and the page fetches misses from packages.typst.org and recompiles.

**Tech stack:** index §3.1. No new dependencies in M3.

**Spec:** §6.3, §6.4, §6.5, §7.3, §8.1–§8.4, §9.3 (safe mode), §14, §15, §16 (Review focus 3, 5, 6, 7).

**Branch:** `m3-offline-packages`. **Tag at the end:** `v0.3.0`.

## Global constraints

Index §3 applies to every task. M3 adds three rules:
- Cache names come only from `cacheNamesFor` in `src/sw/sw-logic.ts`. The SW deletes only caches that start with `CACHE_PREFIX` (`mudrak-`).
- Packages, fonts and other downloaded data go to IndexedDB, never to Cache Storage.
- The only new network origin is `https://packages.typst.org`, already in the CSP. Every package request goes through `fetchPackage` (M3-T04).

## Review focus

1. **Offline reload with a cached package:** after warm-up, a reload with the network off compiles a project that imports a cached package (M3-T10 test `offline reload compiles a project with a cached package`).
2. **Deploy that changes only app code:** the engine and font caches are kept (M3-T01 test `only the shell id changes when only app code changes`).
3. **Offline before the engine is cached:** a clear message appears, the editor works, and compiling waits until the network returns (M3-T02 test `offline before the engine is cached`).
4. **Runaway Typst code:** the watchdog restarts the worker, keeps the last good pages and pauses auto-compile after 3 stops (M3-T08 test `runaway document trips the watchdog`).
5. **Hostile package:** a tarball with a `../` path is rejected and never stored (M3-T04 test `rejects a package with an unsafe path`).

---

### M3-T01: Service worker caches

**Tier:** 3 · **Depends on:** M2 · **Read:** spec §8.1, §3 (caching row); index §3.3; M1-T12's card (what the SW does today)

**Files:**
- Modify: `src/sw/sw.ts`, `src/sw/sw-logic.ts`, `src/sw/sw-logic.test.ts`, `scripts/check-dist.mjs`, `scripts/cache-lists.test.ts`, `src/app/main.ts`
- Create: `src/app/offline-warm.ts`, `src/app/offline-warm.test.ts`, `tests/e2e/offline.spec.ts`

**Interfaces** (M1-T12 already created `CacheLists`, `CacheIds`, `cacheNamesFor`, `cachesToDelete`, `classifyRequest`, `splitCacheLists` and `listId`; this card adds):
```ts
// src/sw/sw-logic.ts
export function missingUrls(list: string[], cached: Set<string>): string[];   // keeps list order
export type SwMessage = { type: 'skipWaiting' } | { type: 'warmOffline' };
export type SwReply = { type: 'warmProgress'; done: number; total: number };
// src/app/offline-warm.ts
export function requestWarmOffline(
  container: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener' | 'removeEventListener'> | undefined,
  onProgress: (p: { done: number; total: number }) => void,
): () => void;   // posts { type: 'warmOffline' } to the controller; returns an unsubscribe; does nothing without a controller
```

**Steps:**
- [x] Brief and scratch plan (a tier-3 task).
- [x] Write the failing tests:
  - `sw-logic.test.ts`:
    - `missingUrls(['/a', '/b', '/c'], new Set(['/b']))` is `['/a', '/c']`;
    - `classifyRequest` with lists `{ shell: ['/Mudrak/index.html'], engine: ['/Mudrak/assets/c.wasm'], fonts: ['/Mudrak/fonts/x.otf'] }` and scope `https://ucorz.github.io/Mudrak/`: a GET for `…/assets/c.wasm` is `'engine'`, a GET for `…/fonts/x.otf` is `'fonts'`, a POST for the same URL is `'pass'`;
    - `cachesToDelete(['mudrak-shell-a', 'mudrak-engine-e', 'mudrak-fonts-f'], ['mudrak-shell-b', 'mudrak-engine-e', 'mudrak-fonts-f'])` is `['mudrak-shell-a']`.
  - `scripts/cache-lists.test.ts`, test `only the shell id changes when only app code changes`: build `CacheIds` from two file sets that differ only in one `assets/*.js` hash; `buildId` differs, `engineId` and `fontsId` are equal.
  - `offline-warm.test.ts`, with a fake container:
    - without a controller, nothing is posted and the returned function is callable;
    - with a controller, `{ type: 'warmOffline' }` is posted, and `warmProgress` messages reach `onProgress` until unsubscribed.
- [x] Run them and see them fail.
- [x] Implement the SW changes in `sw.ts`:
  - **install:** precache the shell list only (unchanged).
  - **fetch:** `'engine'` and `'fonts'` requests are cache-first in their own caches. On a miss, fetch, put a clone in the matching cache when `response.ok`, and return the response.
  - **message `warmOffline`:** for the engine list, then the fonts list, compute `missingUrls` against each cache's keys. Fetch and put each missing URL, one at a time. After each URL (and once at the start), post `{ type: 'warmProgress', done, total }` to `event.source`, where `total` is the length of both lists together and `done` counts the URLs already cached. A failed fetch is skipped; the next warm-up retries it.
  - **activate:** unchanged (`cachesToDelete` with all three current names).
- [x] `main.ts`: after the first successful compile in a page load, call `requestWarmOffline(navigator.serviceWorker, …)` once, and keep the latest progress in a variable that M3-T02 shows.
- [x] `check-dist.mjs`: every URL in the engine and fonts lists embedded in `sw.js` exists in `dist/`; the engine list holds exactly the two `.wasm` files; the fonts list holds the 17 `FONT_FILES` plus `fonts/manifest.json`; no `.wasm` or font file is in the shell list.
- [x] Write `tests/e2e/offline.spec.ts` (Chromium only, `test.skip(browserName !== 'chromium')`), ported from gati-chitra's:
  - `works offline after warm-up`: open `./?e2e=1&sw=1`, wait for the controller, wait until `caches.open(<engine name>)` holds both `.wasm` URLs and the fonts cache holds all 18 URLs (poll with `page.evaluate`); go offline with `context.setOffline(true)`; reload; the template compiles (a page SVG appears) and `export-pdf` downloads a file starting with `%PDF-`.
  - `caches use the mudrak prefix`: every name in `caches.keys()` starts with `mudrak-`.
- [x] Checks: `npm run lint && npm test && npm run build && npm run check:dist && npm run test:e2e -- --project=chromium`
- [ ] Ask for a cross-review (index prompt 2.5.1). Record, then commit: `feat(sw): shell, engine and font caches with warm offline [M3-T01]`

**Done when:** the tests pass; `sw.js` is at most 6 KB gzip (`check:dist`); the SW never touches a cache without the `mudrak-` prefix.

---

### M3-T02: Install, update and offline status

**Tier:** 2 · **Depends on:** M3-T01 · **Read:** spec §8.2, §8.3, §10 (branding assets, manifest); index §5

**Files:**
- Create: `public/manifest.webmanifest`, `scripts/app-icon.svg`, `public/favicon.svg`, `scripts/make-icons.mjs` (port), generated `public/favicon.ico`, `public/apple-touch-icon.png`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-maskable-512.png`, `src/app/install-prompt.ts` (port), `src/app/install-prompt.test.ts` (port), `src/app/busy.ts`, `src/app/busy.test.ts`, `src/core/offline-state.ts`, `src/core/offline-state.test.ts`, `src/app/offline-status.ts`, `src/app/update-toast.ts`, `tests/e2e/pwa.spec.ts`
- Modify: `index.html` (manifest, icons, theme colour), `src/app/chrome.ts` (show `#btn-install` through `setupInstallPrompt`), `src/app/sw-register.ts`, `src/app/main.ts`, `src/core/messages.ts` (one key), `package.json` (script `icons`)

**Interfaces:**
```ts
// src/app/busy.ts
export interface BusyTracker { begin(kind: 'compile' | 'import' | 'sync'): () => void; isBusy(): boolean; whenIdle(): Promise<void> }
export function createBusyTracker(): BusyTracker;
// src/core/offline-state.ts
export interface OfflineInputs { swActive: boolean; warm: { done: number; total: number } | null; missingPackages: string[] }
export type OfflineState = { kind: 'hidden' } | { kind: 'ready' } | { kind: 'preparing'; pct: number } | { kind: 'needs-packages'; n: number };
export function offlineState(i: OfflineInputs): OfflineState;
export function offlineLabel(s: OfflineState): string | null;   // MSG texts; null for 'hidden'
// src/app/install-prompt.ts (port of gati-chitra's)
export function setupInstallPrompt(btn: InstallButtonTarget | null, win?: WindowPromptTarget | null): () => void;
```
New message: `engineOffline: "The Typst engine isn't downloaded yet. Connect to the internet once to finish setting up."`

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `offline-state.test.ts`:
    - `missingPackages: ['@preview/a:1.0.0']` gives `{ kind: 'needs-packages', n: 1 }` whatever the other inputs;
    - `swActive: false` gives `hidden`;
    - `warm: null` gives `hidden`;
    - `warm: { done: 3, total: 18 }` gives `{ kind: 'preparing', pct: 16 }` (floor);
    - `warm: { done: 18, total: 18 }` gives `ready`;
    - `offlineLabel` returns `MSG.offlineReady`, `MSG.offlinePreparing(16)` and `MSG.offlineNeedsPackages(1)` for those states.
  - `busy.test.ts`: `whenIdle()` resolves at once when idle; with two `begin` calls it resolves only after both end functions run; calling an end function twice has no extra effect.
  - `install-prompt.test.ts` (gati-chitra's, ported, with a fake window and button): the button is hidden when running standalone; a `beforeinstallprompt` event shows it; a click without a saved prompt shows a message starting `To install Mudrak`.
  - `pwa.spec.ts`:
    - `manifest is valid`: fetch `manifest.webmanifest`; `name` and `short_name` are `Mudrak`; `start_url` and `scope` are `./`; three icons exist and each URL returns 200.
    - `offline before the engine is cached`: open `./?e2e=1&sw=1` and wait for the controller; delete the engine cache with `caches.delete(…)` in `page.evaluate`; go offline; reload; `dock-message` shows `MSG.engineOffline`; typing in the editor works; go online; within 30 s a page SVG appears. Chromium only.
- [x] Run them and see them fail.
- [x] Implement:
  - The app icon: `scripts/app-icon.svg` and `public/favicon.svg` hold the same mark, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#34495e"/><path d="M16 46V18l16 16 16-16v28" fill="none" stroke="#ecf0f1" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 52h36" stroke="#ecf0f1" stroke-width="4" stroke-linecap="round"/></svg>`. Port `make-icons.mjs` (it uses Playwright's Chromium, already installed) and run `npm run icons`.
  - `manifest.webmanifest`: `name` and `short_name` `Mudrak`; `description` `Write, preview and export Typst documents in your browser. Works offline.`; `start_url` and `scope` `./`; `display` `standalone`; `background_color` and `theme_color` `#f5f5fa`; the three icons as in gati-chitra. No `file_handlers` yet (M4-T10).
  - Port `install-prompt.ts`, replacing "Gati-chitra" with "Mudrak" in its two messages. In `chrome.ts`, stop rendering `#btn-install` as `hidden`; `main.ts` calls `setupInstallPrompt`.
  - Update flow: `sw-register.ts`'s `showUpdate(onReload)` shows `toast-update` with `MSG.updateReady` and a `Reload` button. The button runs `await busy.whenIdle()`, then `onReload()`. The compile scheduler, the import pipeline and (later) sync wrap their work in `busy.begin(…)`.
  - `status-offline` shows `offlineLabel(offlineState(…))`, hidden when null. It updates on warm progress and on `online`/`offline` events. `missingPackages` is `[]` until M3-T06.
  - Engine offline: if the engine's `ready` rejects while `navigator.onLine` is false, show `MSG.engineOffline` in the dock and keep the editor working. On the next `online` event, create a new engine client and re-open the current project.
- [x] Checks (all five). Record, then commit: `feat(app): install prompt, update prompt and offline indicator [M3-T02]`

**Done when:** the tests pass; the update toast never reloads while `busy.isBusy()` is true.

---

### M3-T03: Package scanner

**Tier:** 1 · **Depends on:** M2 · **Read:** spec §6.4

**Files:**
- Create: `src/core/packages-scan.ts`, `src/core/packages-scan.test.ts`

**Interfaces:**
```ts
export interface PackageSpec { namespace: string; name: string; version: string }
export function scanPackageSpecs(text: string): string[];     // unique '@preview/<name>:<version>' in order of first appearance
export function parseSpec(spec: string): PackageSpec | null;   // '@preview/cetz:0.4.2' → { namespace: 'preview', name: 'cetz', version: '0.4.2' }
export function specKey(spec: PackageSpec): string;            // 'preview/cetz/0.4.2' (the PackageBlob.spec format)
export function specFromKey(key: string): PackageSpec | null;  // inverse of specKey
export function specString(spec: PackageSpec): string;         // '@preview/cetz:0.4.2'
export function packageUrl(spec: PackageSpec): string;         // PACKAGES.registry + 'cetz-0.4.2.tar.gz'
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `scanPackageSpecs('#import "@preview/cetz:0.4.2": canvas\n#import "@preview/cetz:0.4.2"\n#import "@preview/fletcher:0.5.8" as f')` is `['@preview/cetz:0.4.2', '@preview/fletcher:0.5.8']`;
  - it ignores `@local/x:1.0.0`, `@preview/Bad:1.0.0` and `@preview/cetz:0.4`;
  - `parseSpec('@preview/cetz:0.4.2')` is `{ namespace: 'preview', name: 'cetz', version: '0.4.2' }`; `parseSpec('cetz')` is `null`;
  - `specKey` gives `'preview/cetz/0.4.2'`; `specFromKey('preview/cetz/0.4.2')` round-trips; `specString` gives `'@preview/cetz:0.4.2'`;
  - `packageUrl` gives `'https://packages.typst.org/preview/cetz-0.4.2.tar.gz'`.
- [x] Implement with the regular expression `/@preview\/([a-z0-9][a-z0-9-]*):(\d+\.\d+\.\d+)/g`. Pure functions; import only `src/core/constants.ts`.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(core): package import scanner [M3-T03]`

**Done when:** the tests pass.

---

### M3-T04: Package cache

**Tier:** 2 · **Depends on:** M3-T03 · **Read:** spec §6.4 (miss, dependencies, validation), §14 (package limits), §15 (`PackageEntry`)

**Files:**
- Create: `src/core/tar.ts`, `src/core/tar.test.ts`, `src/core/package-closure.ts`, `src/core/package-closure.test.ts`, `src/storage/packages.ts`, `src/storage/packages.test.ts`, `scripts/make-fixture-package.mjs`, `tests/fixtures/packages/hello/typst.toml`, `tests/fixtures/packages/hello/lib.typ`, `tests/fixtures/packages/preview-hello-0.1.0.tar.gz` (generated)
- Modify: `src/import/zip-core.ts`, `src/import/zip.worker.ts`, `src/import/zip-client.ts` (add `scanPackage`), `src/core/messages.ts` (four keys)

**Interfaces:**
```ts
// src/core/tar.ts
export interface TarEntry { path: string; bytes: Uint8Array }
export function normalizeTarPath(raw: string): string | null;  // strips leading './'; null for '', '.', or an unsafe path
export function isSafeTarPath(path: string): boolean;          // false if empty, absolute, has a '..' or empty segment, a backslash or NUL
export function readTar(tar: Uint8Array): { entries: TarEntry[]; unsafe: string[] };  // regular files only
// src/core/package-closure.ts
export function resolveClosure(roots: string[], deps: {
  load(spec: string): Promise<{ imports: string[]; bytes: number }>;
  maxPackages: number; maxBytes: number;
}): Promise<{ specs: string[]; bytes: number; stoppedAt?: 'packages' | 'bytes' }>;   // breadth-first, each spec once
// src/storage/packages.ts
export interface PackageCache {
  get(key: string): Promise<PackageEntry | undefined>;   // key is specKey(...)
  has(key: string): Promise<boolean>;
  put(entry: Omit<PackageEntry, 'fetchedAt' | 'lastUsedAt'>, now: number): Promise<PackageEntry>;
  touch(key: string, now: number): Promise<void>;
  list(): Promise<PackageEntry[]>;
  remove(key: string): Promise<void>;
}
export function createPackageCache(db: IDBPDatabase<MudrakSchema>): PackageCache;
export interface PackageScan { imports: string[]; unpackedBytes: number; unsafe: string[] }
export class PackageFetchError extends Error { constructor(readonly spec: string, readonly reason: 'not-found' | 'too-large' | 'unsafe' | 'network') }
export function fetchPackage(spec: PackageSpec, deps: { fetch: typeof fetch; scan(tarGz: ArrayBuffer): Promise<PackageScan> }): Promise<{ tarGz: Blob; scan: PackageScan }>;
// zip-client.ts (added): scanPackage(tarGz: ArrayBuffer): Promise<PackageScan>
```
`PackageEntry` (spec §15): `{ spec, tarGz, size, imports, fetchedAt, lastUsedAt }`, where `spec` holds the `specKey`.

New messages:
- `packageTooLarge: (spec: string) => \`${spec} is larger than 30 MiB and wasn't downloaded.\``
- `packageUnsafe: (spec: string) => \`${spec} contains unsafe file paths and was rejected.\``
- `packageFetchFailed: (spec: string) => \`Couldn't download ${spec}. Check the name and version.\``
- `packageLimit: 'This project uses more packages than Mudrak allows (50 packages or 200 MiB).'`

**Steps:**
- [x] Brief.
- [x] `scripts/make-fixture-package.mjs`: write a deterministic ustar archive of `tests/fixtures/packages/hello/` with entries `typst.toml` and `lib.typ` (mode `0000644`, uid/gid 0, mtime 0, owner names empty, typeflag `0`, magic `ustar\0`, version `00`, checksum over the header with the checksum field as 8 spaces, written as 6 octal digits, NUL, space). Pad each file to 512 bytes, end with two zero blocks, and gzip with `zlib.gzipSync(tar, { level: 9 })` (Node writes a zero timestamp, so the output is the same on every run). Output: `tests/fixtures/packages/preview-hello-0.1.0.tar.gz`. Fixture content:
  - `typst.toml`: `[package]`, `name = "hello"`, `version = "0.1.0"`, `entrypoint = "lib.typ"`, `authors = ["Mudrak tests"]`, `license = "MIT"`, `description = "Test fixture"`.
  - `lib.typ`: `#let hello(name) = [Hello, #name!]`
- [x] Write the failing tests:
  - `tar.test.ts` (build archives in memory with a small helper in the test file):
    - the fixture tarball, gunzipped with `fflate.gunzipSync`, reads as `typst.toml` and `lib.typ` with the right bytes;
    - entries named `.`, `./` and directories (typeflag `5`) are skipped, and `./lib.typ` becomes `lib.typ`;
    - a GNU long-name record (typeflag `L`) sets the next entry's path; a pax record (typeflag `x`) with `path=deep/name.typ` sets it too;
    - `../evil.typ`, `/abs.typ`, `a\\b.typ`, `a//b.typ` and `a\u0000b` land in `unsafe`, not `entries`;
    - `isSafeTarPath('lib/util.typ')` is true.
  - `package-closure.test.ts`:
    - roots `['@preview/a:1.0.0']` with `a → b, c` and `b → c` give `specs` `['@preview/a:1.0.0', '@preview/b:1.0.0', '@preview/c:1.0.0']`;
    - a cycle `a → b → a` ends;
    - with `maxPackages: 2` the result has 2 specs and `stoppedAt: 'packages'`;
    - with `maxBytes` smaller than the sum, `stoppedAt` is `'bytes'`.
  - `packages.test.ts` (fake-indexeddb; `fetch` is a stub):
    - `put` then `get` round-trips the blob, `size` and `imports`;
    - `fetchPackage` throws `PackageFetchError` with reason `not-found` on 404, `too-large` when `content-length` is over `LIMITS.packageMaxBytes` (without reading the body), `too-large` when the streamed body passes the limit, and `network` when `fetch` rejects;
    - `rejects a package with an unsafe path`: the stub scan returns `unsafe: ['../x']`, so the result is reason `unsafe` and nothing is stored.
- [x] Run them and see them fail.
- [x] Implement:
  - `readTar`: read 512-byte headers until a zero block. The name is bytes 0–99, plus the ustar prefix (bytes 345–499) when present. Size is octal at bytes 124–135; the typeflag is byte 156. Handle typeflags `0` and NUL (file), `5` (directory, skip), `L` (GNU long name), `x` (pax, use `path=`) and `g` (skip). Run every path through `normalizeTarPath`.
  - `zip-core.ts` gets `scanPackageBytes(tarGz: Uint8Array): PackageScan`: `gunzipSync`, `readTar`, `scanPackageSpecs` over every `.typ` entry, the sum of entry sizes, and the unsafe list. The zip worker answers a `scanPackage` message with it.
  - `fetchPackage`: GET `packageUrl(spec)`; check `content-length` first, then count bytes while reading the body; scan; reject unsafe packages; return the blob and the scan.
- [x] Run `node scripts/make-fixture-package.mjs` once, and commit the generated tarball.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(packages): package cache and fetcher [M3-T04]`

**Done when:** the tests pass; no package with an unsafe path can reach `PackageCache.put`.

---

### M3-T05: Package registry

**Tier:** 3 · **Depends on:** M3-T04 · **Read:** spec §6.1 item 5, §6.4; the engine notes, Packages section

**Files:**
- Create: `src/engine/registry.ts`, `src/engine/registry.test.ts`, `src/core/package-diagnostics.ts`, `src/core/package-diagnostics.test.ts`, `src/app/packages-loop.ts`, `src/app/packages-loop.test.ts`, `tests/e2e/packages.spec.ts`
- Modify: `src/engine/compiler.ts` (init with the access model and registry), `src/engine/engine.worker.ts` (`addPackage`), `src/engine/client.ts` (`addPackage`), `src/app/project-loader.ts`, `src/app/main.ts`, `tests/e2e/network.spec.ts`

**Interfaces:**
```ts
// src/engine/registry.ts (worker side)
export interface AccessModelLike { insertFile(path: string, data: Uint8Array, mtime: Date): void }
export interface ResolveContextLike { untar(data: Uint8Array, cb: (path: string, data: Uint8Array, mtime: number) => void): void }
export interface CachedRegistry {
  resolve(spec: PackageSpec, ctx: ResolveContextLike): string | undefined;   // the typst.ts PackageRegistry method
  add(pkg: PackageBlob): void;
  takeMisses(): string[];   // '@preview/name:version' strings missed since the last call
}
export function createCachedRegistry(accessModel: AccessModelLike): CachedRegistry;
// src/engine/client.ts (added)
addPackage(pkg: PackageBlob): void;   // transfers pkg.tarGz
// src/core/package-diagnostics.ts
export function packageDiagnostics(missing: string[], files: { path: string; text: string }[], mainFile: string): Diagnostic[];
// src/app/packages-loop.ts
export interface PackagesLoop {
  blobsFor(texts: string[]): Promise<PackageBlob[]>;            // cached closure for openProject
  onCompiled(r: CompileResult): Promise<'recompile' | 'done'>;
}
export function createPackagesLoop(deps: {
  cache: PackageCache; engine: Pick<EngineClient, 'addPackage'>; zip: Pick<ZipClient, 'scanPackage'>;
  fetch: typeof fetch; online(): boolean; autoDownload(): boolean; now(): number; onMessage(text: string): void;
}): PackagesLoop;
```

**Steps:**
- [x] Brief and scratch plan (a tier-3 task).
- [x] Write the failing tests:
  - `registry.test.ts` (a fake access model records `insertFile` calls; a fake context's `untar` calls back with fixed entries):
    - an added package resolves to `/@memory/packages/preview/hello/0.1.0` and inserts `…/lib.typ` and `…/typst.toml`;
    - a second `resolve` of the same spec doesn't untar again;
    - an entry `../x` from `untar` is skipped;
    - an unknown spec returns `undefined`, and `takeMisses()` returns `['@preview/nope:1.0.0']` once, then `[]`.
  - `package-diagnostics.test.ts`: with `main.typ` holding `#import "@preview/nope:1.0.0"` on line 3, the result is one error with `path: 'main.typ'`, `line: 3`, `col: 1` and `message: MSG.packageMissing('@preview/nope:1.0.0')`; a spec that no file mentions is reported at `mainFile`, line 1.
  - `packages-loop.test.ts` (fake cache, engine, zip and fetch):
    - a missing spec with `online()` and `autoDownload()` true is fetched, stored, sent with `addPackage`, and the result is `'recompile'`;
    - offline, nothing is fetched and the result is `'done'`;
    - a spec that failed once isn't fetched again in the same session;
    - dependencies of a fetched package (from its scan) are fetched too, up to the limits; over a limit, `onMessage(MSG.packageLimit)` is called.
  - `packages.spec.ts` (route `https://packages.typst.org/preview/hello-0.1.0.tar.gz` to the fixture tarball):
    - `fetches a package on first use`: a document with `#import "@preview/hello:0.1.0": hello` and `#hello("Typst")` compiles with no errors, and the request count to that URL is 1;
    - `reuses the cached package after reload`: reload; the document compiles with no new request to packages.typst.org;
    - `missing package offline shows a clear error`: `context.setOffline(true)`, a document imports `@preview/nope:1.0.0`, and `diagnostics-list` contains `MSG.packageMissing('@preview/nope:1.0.0')`.
- [x] Run them and see them fail.
- [x] Implement:
  - `compiler.ts`: create one `MemoryAccessModel` and one registry per worker, and add `withAccessModel(accessModel)` and `withPackageRegistry(registry)` to `beforeBuild`. Check the import path of `MemoryAccessModel` in `node_modules` (engine notes, Packages). After each compile, put `registry.takeMisses()` into `missingPackages`.
  - `openProject` adds every `packages` entry to the registry. `addPackage` adds one.
  - The worker's `untar` callback runs each path through `normalizeTarPath` and skips nulls.
  - `packages-loop.ts`: `blobsFor` scans the texts, resolves the closure over cached entries (their stored `imports`) and returns the blobs. `onCompiled` handles `missingPackages` as in the tests and touches `lastUsedAt` for cached specs it sends.
  - `project-loader.ts`: send `blobsFor(…)` with `openProject`. After a compile whose `onCompiled` returns `'recompile'`, compile again, at most `LIMITS.packagesPerProject` rounds per edit.
  - Diagnostics: for each missing spec that wasn't fetched, add `packageDiagnostics(…)` to the list, and drop raw engine diagnostics whose message contains that spec's `name:version` text.
  - `network.spec.ts`: add the case that a routed package request is the only request outside the page origin.
- [ ] Checks (all five). Ask for a cross-review. Record, then commit: `feat(engine): cached package registry with fetch-and-recompile loop [M3-T05]`

**Done when:** the tests pass; the worker never fetches anything itself; `FetchPackageRegistry` appears nowhere (`grep -rn FetchPackageRegistry src` is empty).

---

### M3-T06: Prefetch, badge and settings

**Tier:** 2 · **Depends on:** M3-T05 · **Read:** spec §6.4 (offline, "Make project available offline"), §7.2 step 9–10, §7.3, §8.3

**Files:**
- Create: `src/app/project-offline.ts`, `src/app/project-offline.test.ts`, `src/app/dialogs/settings.ts`, `tests/e2e/prefetch.spec.ts`
- Modify: `src/app/import-ui.ts`, `src/app/dialogs/import-report.ts`, `src/app/explorer/project-switcher.ts`, `src/app/offline-status.ts`, `src/app/main.ts`

**Interfaces:**
```ts
// src/app/project-offline.ts
export function missingPackagesFor(texts: string[], cache: Pick<PackageCache, 'get'>): Promise<string[]>;  // uncached specs in the closure
export function makeAvailableOffline(projectId: ProjectId, deps: { store: ProjectStore; loop: PackagesLoop; warm(): void }): Promise<{ fetched: number; missing: string[] }>;
// src/app/dialogs/settings.ts
export interface SettingsSection { id: string; title: string; render(container: HTMLElement): void }
export function registerSettingsSection(s: SettingsSection): void;   // sections show in registration order
export function openSettings(): void;                                 // opens dialog-settings
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `project-offline.test.ts`: with `@preview/a:1.0.0` cached (imports `@preview/b:1.0.0`) and `b` not cached, `missingPackagesFor(['#import "@preview/a:1.0.0"'], cache)` is `['@preview/b:1.0.0']`.
  - `prefetch.spec.ts` (fixture tarball routed as in M3-T05):
    - `import prefetches packages`: import a folder whose `main.typ` imports `@preview/hello:0.1.0`; the import report lists `@preview/hello:0.1.0` as cached and says the project is offline-ready.
    - `badge lists missing packages`: offline, import the same folder after clearing the package store; the report and the switcher badge read `MSG.offlineNeedsPackages(1)`.
    - `make available offline fetches everything`: go online, choose "Make available offline" in the project menu; the badge reads `MSG.offlineReady`.
    - `settings toggle stops automatic downloads`: open `dialog-settings`, turn off "Download packages automatically"; a new import makes no request to packages.typst.org.
- [x] Run them and see them fail.
- [x] Implement:
  - After a successful import, if online and auto-download is on, run `makeAvailableOffline` for the new project.
  - The import report gets a Packages section (each spec with "cached" or "not downloaded") and a verdict line: `MSG.offlineReady`, or `MSG.offlineNeedsPackages(n)`.
  - The switcher shows a small badge per project. Compute it when the menu opens and cache it per project `updatedAt`.
  - `status-offline` now passes the current project's `missingPackages` to `offlineState`.
  - The project menu gets "Make available offline".
  - The Settings dialog (`dialog-settings`, a native `<dialog>` like the others) starts with two sections: Packages (a switch "Download packages automatically", stored under `SETTINGS_KEYS.autoPackages`, on unless the value is `'false'`) and Storage (a button that opens `dialog-storage`). The switcher menu gets "Settings…".
- [x] Checks (all five). Record, then commit: `feat(packages): prefetch on import and offline-ready badge [M3-T06]`

**Done when:** the tests pass; axe is clean with `dialog-settings` open.

---

### M3-T07: Fonts

**Tier:** 2 · **Depends on:** M3-T05 · **Read:** spec §6.3 (project fonts, font packs), §15 (`FontEntry`); the engine notes, Fonts section

**Files:**
- Create: `src/core/font-packs.ts`, `src/core/font-packs.test.ts`, `src/storage/fonts.ts`, `src/storage/fonts.test.ts`, `src/app/dialogs/fonts.ts`, `public/font-packs/` (three files), `public/font-packs/LICENSES/` (`OFL-NotoSansCJK.txt`, `OFL-NotoSerifCJK.txt`, `OFL-NotoColorEmoji.txt`), `tests/e2e/fonts.spec.ts`
- Modify: `scripts/fetch-fonts.mjs` (`--packs`), `scripts/fonts.lock.json`, `src/engine/compiler.ts`, `src/engine/engine.worker.ts`, `src/app/project-loader.ts`, `src/app/main.ts`

**Interfaces:**
```ts
// src/core/font-packs.ts
export interface FontPack { id: 'cjk-sc' | 'emoji'; name: string; files: { file: string; bytes: number }[] }
export const FONT_PACKS: readonly FontPack[];
export const FONT_EXT: readonly string[];   // ['ttf', 'otf', 'ttc']
export function fontKey(projectFonts: { id: string; sha256: string }[], packIds: string[]): string;  // '' when both are empty
// src/storage/fonts.ts
export interface FontStore {
  listPacks(): Promise<FontEntry[]>;                         // projectId null
  putPackFile(packId: string, fileName: string, blob: Blob): Promise<FontEntry>;   // id `${packId}/${fileName}`
  removePack(packId: string): Promise<void>;
}
export function createFontStore(db: IDBPDatabase<MudrakSchema>): FontStore;
```
`FONT_PACKS`, exact values:
```ts
[
  { id: 'cjk-sc', name: 'Chinese (Simplified): Noto Sans SC and Noto Serif SC', files: [
    { file: 'NotoSansSC-Regular.otf', bytes: 8331336 }, { file: 'NotoSerifSC-Regular.otf', bytes: 11625800 } ] },
  { id: 'emoji', name: 'Colour emoji: Noto Color Emoji', files: [ { file: 'NotoColorEmoji.ttf', bytes: 10673480 } ] },
]
```
Sources for `fetch-fonts.mjs --packs`:
- `https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf`
- `https://raw.githubusercontent.com/notofonts/noto-cjk/Serif2.003/Serif/SubsetOTF/SC/NotoSerifSC-Regular.otf`
- `https://raw.githubusercontent.com/googlefonts/noto-emoji/v2.051/fonts/NotoColorEmoji.ttf`
- Licences: `https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/LICENSE`, `https://raw.githubusercontent.com/notofonts/noto-cjk/Serif2.003/Serif/LICENSE`, `https://raw.githubusercontent.com/googlefonts/noto-emoji/v2.051/fonts/LICENSE`

**Steps:**
- [x] Brief.
- [x] Run `node scripts/fetch-fonts.mjs --packs --update` after extending the script. It checks that each file's size equals `bytes` and records its SHA-256 in `fonts.lock.json`.
- [x] Write the failing tests:
  - `font-packs.test.ts`: `fontKey([], [])` is `''`; `fontKey([{ id: 'b', sha256: '2' }, { id: 'a', sha256: '1' }], ['emoji'])` is `'a:1,b:2,pack:emoji'`; every pack file exists in `public/font-packs/` with exactly `bytes` bytes.
  - `fonts.test.ts`: `putPackFile` then `listPacks` returns the entry with `projectId: null`; `removePack('emoji')` removes only that pack's files.
  - `fonts.spec.ts`:
    - `project fonts are used`: add `fonts/NotoSansSC-Regular.otf` to the current project through the test hook (bytes fetched from `font-packs/` on the preview server); compile `#text(font: "Noto Sans SC")[中文]`; no diagnostic message contains `unknown font family`.
    - `emoji pack downloads on request`: open `dialog-fonts`; the emoji row shows its size in MB; click Download; compile `#text(font: "Noto Color Emoji")[😀]`; no `unknown font family` diagnostic; reload, and it still compiles that way.
    - `font packs aren't precached`: `font-packs/` appears in none of the SW's three lists (read `sw.js`).
- [x] Run them and see them fail.
- [x] Implement:
  - `openProject` sends the project's font files (`FONT_EXT`) and the installed pack files as `fonts`, plus `fontKey`.
  - The worker keeps the current `fontKey`. When an `openProject` brings a different key, it creates a new compiler with `createTypstCompiler()` and runs `init` again with the cached module and `loadFonts([...default lazy fonts, ...the new buffers])`, keeping the same access model and registry. The engine notes say why: fonts can only be added at init.
  - Adding, removing or replacing a font file in the project re-opens the project in the engine.
  - The Fonts dialog (`dialog-fonts`) lists the project's fonts and each pack with its total size, plus Download or Remove. A download fetches `${import.meta.env.BASE_URL}font-packs/<file>`, shows progress in the dialog, stores the files, then re-opens the project. Open it from Settings (a "Fonts" section with an "Open fonts…" button) and from the import report's fonts line.
- [x] Checks (all five). Record, then commit: `feat(fonts): project fonts and optional font packs [M3-T07]`

**Done when:** the tests pass; pack files are fetched only when the user asks.

---

### M3-T08: Watchdog and safe mode

**Tier:** 2 · **Depends on:** M2 · **Read:** spec §6.1 item 3, §6.5, §9.3 (safe mode), §14 (`TIMING`)

**Files:**
- Create: `src/engine/watchdog.ts`, `src/engine/watchdog.test.ts`, `src/core/safe-mode.ts`, `src/core/safe-mode.test.ts`, `src/app/safe-mode-ui.ts`, `tests/fixtures/docs/runaway.typ`, `tests/e2e/watchdog.spec.ts`
- Modify: `src/engine/client.ts` (`restart`), `src/engine/compiler.ts` (cache eviction), `src/app/test-hook.ts` (`e2eNumber`), `src/app/project-loader.ts`, `src/app/main.ts`, `src/core/messages.ts` (one key)

**Interfaces:**
```ts
// src/engine/watchdog.ts
export interface Watchdog {
  guard(run: () => Promise<CompileResult>): Promise<CompileResult | null>;   // null when the compile was stopped
  readonly paused: boolean;
  resume(): void;
}
export function createWatchdog(opts: {
  timeoutMs: number; pauseAfterKills: number; restart(): Promise<void>;
  onKill(kills: number): void; onPause(): void;
  setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void;
}): Watchdog;
export function shouldEvict(compiles: number, every?: number): boolean;   // every defaults to 20
// src/engine/client.ts (added)
restart(): Promise<void>;   // terminates the worker, starts a new one with the cached module; pending requests reject with EngineRestartedError
export class EngineRestartedError extends Error {}
// src/core/safe-mode.ts
export function bootDecision(count: number): { safeMode: boolean; next: number };
// src/app/test-hook.ts (added)
export function e2eNumber(name: string, fallback: number): number;   // reads a URL parameter only when e2e=1
```
New message: `safeMode: 'Safe mode: the last two starts failed, so auto-compile and sync are off. Export your work, then leave safe mode.'` (button: `Leave safe mode`).

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `watchdog.test.ts` (fake timers):
    - a run that never settles is stopped at 20,000 ms: `restart` is called once, `onKill(1)`, and `guard` returns `null`;
    - three stops in a row set `paused` and call `onPause` once;
    - a successful run in between resets the count;
    - `resume()` clears `paused` and the count;
    - `shouldEvict(20)` and `shouldEvict(40)` are true; `shouldEvict(0)` and `shouldEvict(19)` are false.
  - `safe-mode.test.ts`: `bootDecision(0)` is `{ safeMode: false, next: 1 }`; `bootDecision(1)` is `{ safeMode: false, next: 2 }`; `bootDecision(2)` is `{ safeMode: true, next: 3 }`; `bootDecision(NaN)` acts like 0.
  - `watchdog.spec.ts` (open with `?e2e=1&compileTimeoutMs=2000`):
    - `runaway document trips the watchdog`: with the template's pages showing, replace the document with `runaway.typ` through the test hook; `dock-message` shows `MSG.compileTimeout`; the template's page SVGs stay visible; within 20 s `MSG.autoCompilePaused` appears; Mod+Enter starts a compile again.
    - `safe mode after two failed starts`: set `localStorage['mudrak:v1:bootCount'] = '2'` and reload; `banner-safe-mode` is visible; no compile runs until the Compile button is pressed; "Leave safe mode" reloads without the banner.
- [ ] `runaway.typ`: `#{ let n = 0; for i in range(100000) { for j in range(100000) { n += 1 } }; n }`
- [ ] Run them and see them fail.
- [ ] Implement:
  - The compile path runs through `watchdog.guard`. After a stop, show `MSG.compileTimeout`, keep the preview, `restart()` the engine, re-open the project, and schedule the next automatic compile, unless the watchdog is paused. When paused, show `MSG.autoCompilePaused`; Mod+Enter and the Compile action call `resume()` first.
  - `TIMING.compileTimeoutMs` is read through `e2eNumber('compileTimeoutMs', TIMING.compileTimeoutMs)`.
  - Worker: count successful compiles and call `compiler.evictCache(30)` when `shouldEvict(count)` is true and the method exists.
  - Boot: read `SETTINGS_KEYS.bootCount`, store `next`, and reset it to `'0'` `TIMING.safeModeResetMs` after the first preview (or after the engine fails to start, since that isn't a crash). In safe mode, don't auto-compile and don't auto-sync (M5 checks the same flag), and show `banner-safe-mode` with `MSG.safeMode`.
- [ ] Checks (all five). Record, then commit: `feat(engine): compile watchdog, auto-compile pause and safe mode [M3-T08]`

**Done when:** the tests pass; a restart reuses the cached module (no second download of the `.wasm` in the network log).

---

### M3-T09: Notices

**Tier:** 1 · **Depends on:** M2 · **Read:** spec §8.4 (Safari, backup reminder)

**Files:**
- Create: `src/core/notices.ts`, `src/core/notices.test.ts`, `src/storage/kv.ts`, `src/storage/kv.test.ts`, `src/app/notices-ui.ts`, `tests/e2e/notices.spec.ts`
- Modify: `src/app/export-project.ts` (mark a safe copy), `src/app/main.ts`, `src/core/messages.ts` (one key)

**Interfaces:**
```ts
// src/core/notices.ts
export const WEEK_MS: number;   // 7 * 24 * 60 * 60 * 1000
export function isSafariUA(ua: string): boolean;
export function shouldShowSafariNotice(i: { isSafari: boolean; persisted: boolean; lastShownAt?: number; now: number }): boolean;
export function needsBackupReminder(i: { updatedAt: number; lastSafeCopyAt?: number; now: number }): boolean;
// src/storage/kv.ts
export function getKv<T>(db: IDBPDatabase<MudrakSchema>, key: string): Promise<T | undefined>;
export function setKv(db: IDBPDatabase<MudrakSchema>, key: string, value: unknown): Promise<void>;
export function markSafeCopy(db: IDBPDatabase<MudrakSchema>, projectId: ProjectId, now: number): Promise<void>;   // key `safeCopy:<id>`
export function getSafeCopy(db: IDBPDatabase<MudrakSchema>, projectId: ProjectId): Promise<number | undefined>;
```
New message: `backupReminder: 'This project changed this week but has no recent backup. Export it, or sync it to Drive.'` (button: `Export`).

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `notices.test.ts`:
    - `isSafariUA` is true for `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15` and for an iPhone Safari string; false for Chrome (`… Chrome/131.0.0.0 Safari/537.36`), Edge (`Edg/`), Firefox, `CriOS` and `FxiOS`;
    - `shouldShowSafariNotice`: false when `persisted`; true when never shown; false 6 days after the last showing; true 7 days after;
    - `needsBackupReminder`: true when updated 1 day ago and never copied; false when copied 2 days ago; false when not updated in 8 days.
  - `kv.test.ts`: `setKv` then `getKv` round-trips; `markSafeCopy` then `getSafeCopy` returns the time.
  - `notices.spec.ts`:
    - `safari notice shows once a week`: WebKit only, with `navigator.storage.persist` stubbed to resolve `false` by an init script; `banner-safari` shows `MSG.safariEviction`; "Got it" hides it; after a reload it stays hidden.
    - `backup reminder after a week without a copy`: edit the project, then set its `safeCopy` time to 8 days ago through the test hook and reload; `dock-message` shows `MSG.backupReminder`; its Export button opens `dialog-export`; exporting the project zip clears the reminder.
- [ ] Run them and see them fail. Implement. The Safari notice records `SETTINGS_KEYS.safariNoticeAt` when dismissed. Project zip export, the all-projects export (M2-T14), backups (M5-T08) and successful syncs (M5-T06) call `markSafeCopy`.
- [ ] Checks (all five). Record, then commit: `feat(app): Safari storage notice and backup reminder [M3-T09]`

**Done when:** the tests pass.

---

### M3-T10: M3 release

**Tier:** 2 · **Depends on:** all M3 tasks · **Read:** spec §17 (M3 gates); this file's Review focus

**Files:**
- Modify: `tests/e2e/offline.spec.ts`, `package.json` (version `0.3.0`), `DECISIONS.md`, `handoff.md`

**Steps:**
- [ ] Brief.
- [ ] Add to `offline.spec.ts` the test `offline reload compiles a project with a cached package`: route the fixture tarball, open a document that imports `@preview/hello:0.1.0`, wait for warm-up to finish (`status-offline` reads `MSG.offlineReady`), go offline, reload, and expect zero diagnostics and a page SVG.
- [ ] Run `BASE_PATH=/Mudrak/ npm run test:e2e` (all five projects). Fix failures with `systematic-debugging`.
- [ ] Confirm each Review focus item has a passing test, and name the tests in `handoff.md`.
- [ ] Get a cross-review of the milestone (index prompt 2.5.1) and fix the findings (2.5.2).
- [ ] Set the version to `0.3.0`. Commit: `release: v0.3.0 offline and packages [M3-T10]`. Tag it: `git tag v0.3.0`.
- [ ] Stop and list the owner's manual checks:
  - on the deployed site, load once, wait for "Offline ready", turn Wi-Fi off, reload, and compile a document that uses a package you imported before;
  - deploy a small text change and confirm the browser downloads no `.wasm` again (DevTools → Network);
  - merge, push and check the deploy.

**Done when:** every M3 gate in spec §17 is checked; the tag exists.
