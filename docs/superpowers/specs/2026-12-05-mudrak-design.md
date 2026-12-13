# Mudrak: Project Specification v3.0

Mudrak is a browser-based Typst editor hosted on GitHub Pages. It compiles Typst in the browser with WebAssembly, shows a live preview, exports PDF, imports local files and folders, works offline after first load, and can optionally sync and back up projects to the user's Google Drive.

- Version: v3.0 (2026-12-05). Replaces v2.2 and the v1 spec.
- Name: Mudrak, kept in one constant (`BRAND.name`).
- Site: `https://ucorz.github.io/Mudrak/`. Repository: `https://github.com/ucorz/Mudrak`, in the `ucorz` GitHub organisation (§19.1). GitHub Pages paths are case-sensitive, so the path keeps the capital M.
- Reference app for look, structure and conventions: `https://u77w41.github.io/gati-chitra/` (source: `https://github.com/U77w41/gati-chitra`).

> **For coding agents.** This document is the design; don't re-decide it. The plan that builds it is already written: start with `docs/superpowers/plans/2026-12-05-mudrak-00-index.md`, which links the six milestone files and their task cards. The working rules (session start, task loop, skills, stop conditions, git) are in `AGENTS.md`. Where this document leaves something open (§19.2) and the task card doesn't decide it, pick the simplest option and add a line to `DECISIONS.md` in the form `<task-id>: chose X because Y`. When this document and an installed library disagree, read the library's `.d.ts` files in `node_modules`, follow the library, record the difference, and stop if it changes what gets built (AGENTS.md §6).

---

## 0. Rules for the implementer

`AGENTS.md` holds the rules every coding agent follows: the start of a session, the task loop (brief, tests first, implement, verify, record, commit), the skills to install and when to use them, the commands, the stop conditions, the git rules and the project rules. `CLAUDE.md` and `GEMINI.md` import it. Two of its rules matter for reading this document:

- Read §3 (constraints) and §12 (security) before writing any code.
- Copy exact values (constants, messages, names, versions) from this document and the task cards, character for character.

The commands:

```
npm test            # unit tests (Vitest)
npm run lint        # oxlint
npm run build       # type check (app, workers, service worker) and production build
npm run check:dist  # budgets, base path, CSP, precache lists
npm run test:e2e    # Playwright: chromium, firefox, webkit, mobile-chrome, mobile-safari
```

---

## 1. Intent

- **What it is:** a static, installable Typst IDE that runs entirely in the browser. No account and no server are needed.
- **Who it's for:**
  - People who want to write Typst without installing anything.
  - People who already have Typst projects as folders or zips and want to open, edit and export them.
  - People who want their projects in their own Google Drive.
- **Why GitHub Pages only:** hosting is free and there's no server to run or secure. Every feature has to work inside the limits in §3.
- **Success looks like:**
  1. A first-time visitor sees a compiled template within seconds, and can type while the engine downloads.
  2. A user drops a project folder (or a zip) and it compiles. After that, it keeps working with the network off, including package imports.
  3. Exported PDFs match the Typst CLI for the same Typst version and fonts.
  4. Nothing leaves the device unless the user connects Google Drive or a project imports a Typst Universe package.
  5. A hostile file, zip, link or package cannot run script on the site, leak data or freeze the tab.

## 2. Goals, non-goals, anti-goals

**Goals:** fast live preview; multi-file projects with images, bibliographies, fonts and Typst Universe packages; local import and export; offline-first storage; optional Drive sync, conflict handling and snapshot backups; the gati-chitra look; strong client-side security.

**Non-goals for v1:**
- Real-time collaboration.
- Other cloud providers (Dropbox, OneDrive, GitHub).
- LaTeX conversion.
- A UI for Typst's experimental HTML export.
- A full language server (hover docs, go-to-definition).
- Translations.

**Anti-goals.** Any of these makes the build a failure, even if everything else works:
- A server, proxy or serverless function.
- Analytics, trackers or CDNs at runtime.
- COOP/COEP headers or `coi-serviceworker`.
- Google tokens written to storage.
- Silently overwriting local or Drive data.
- Requiring Google to use the editor.
- Loading any third-party script before the user opts in to Google Drive (§11.1).

---

## 3. Hard constraints (GitHub Pages)

| Constraint | Consequence for the design |
|---|---|
| No server, no secrets | OAuth with the Google Identity Services (GIS) token model and a public Client ID. There is never a client secret, in the repo or in CI. |
| No custom HTTP headers | The CSP is a `<meta>` tag (§12.2). `frame-ancestors`, `report-uri` and `sandbox` are unavailable. There is no COOP/COEP, so the WASM engine runs single-threaded with no `SharedArrayBuffer`. That keeps GIS OAuth popups working. The service worker must never add COOP or COEP headers. |
| Caching: GitHub Pages sends `Cache-Control: max-age=600` and gzip only (no brotli) | The service worker provides long-term caching. The engine and fonts are cached by content hash, so an app deploy doesn't re-download about 11 MB of WASM. |
| Size and traffic limits: published site ≤ 1 GB, deploys time out after 10 min, soft limit of 100 GB/month bandwidth | A first visit transfers about 12–18 MB (engine plus fonts, §13). That's roughly 5,500 first-time visitors a month within the soft limit. Repeat visits cost almost nothing because of the service worker. |
| One static HTML page | State goes in IndexedDB, plus optional hash parameters (`#share=…`). There are no history routes. `404.html` links back to the app, as in gati-chitra. |
| Base path | An absolute `BASE_PATH` env: `/Mudrak/` (repo `ucorz/Mudrak`; GitHub Pages paths are case-sensitive). The organisation root is kept for the ucorz landing page (§3.1). CI computes it from the repo name, as gati-chitra's `deploy.yml` does. Every URL (JS, workers, WASM, fonts, SW, manifest, templates) derives from `import.meta.env.BASE_URL`. `check:dist` fails on any asset URL outside `BASE_PATH`. |
| Origin isolation | Storage, Cache Storage, service-worker caches and the OAuth "Authorized JavaScript origin" are per origin, not per path. Mudrak lives on `https://ucorz.github.io`, apart from the sites under `u77w41.github.io`. It shares this origin only with future ucorz apps, under the suite rules in §3.1. |
| Supported browsers | Current and previous major versions of Chrome, Edge, Firefox and Safari, on desktop and mobile. Capability differences are in §7.6. |

### 3.1 ucorz suite rules

Future ucorz apps (document, spreadsheet and LaTeX editors) will share the `https://ucorz.github.io` origin with Mudrak, like the apps of one office suite. A bug in one of them could reach the others' local data and their Google sign-in origin. So every ucorz app, Mudrak first, follows these rules. Copy this section into each new app's spec. Anything experimental, or anything that loads third-party scripts, goes in another account or organisation.

1. **Layout:** each app is a project repo served at `/<repository name>/` (`/Mudrak/`, case-sensitive). The organisation root repo `ucorz/ucorz.github.io` is a landing page only (§18).
2. **Security baseline:** the CSP and controls in §12.2: no inline or eval'd scripts, no third-party scripts except opt-in Google sign-in, no analytics, the same supply-chain rules.
3. **Namespacing:** each app prefixes everything with its slug. For Mudrak that's IndexedDB `mudrak`, localStorage `mudrak:v1:*`, caches `mudrak-*`, locks and channels `mudrak:*`.
4. **Service workers:** each SW is scoped to its own path. It deletes only caches with its own prefix and answers only its own URLs (§8.1). The landing page never registers a service worker.
5. **Google:** each app has its own Google Cloud project and Client ID.
   - Its consent screen shows the app's name with the ucorz logo.
   - Its Drive access covers only its own files.
   - Every project lists the same Authorized JavaScript origin, `https://ucorz.github.io`.
   - One Search Console verification of `https://ucorz.github.io/`, done through the landing repo, covers brand verification for every project.
6. **Shared look:**
   - The gati-chitra tokens and header, with the ucorz logo beside the app's name.
   - The theme key `StackColorScheme`, which keeps light or dark in step across ucorz apps.
   - A "ucorz apps" group in the header's tools menu.
7. **Shared storage limits:** storage quota, the persistence grant and Safari's 7-day counter are per origin. Using any ucorz app keeps all of their data alive in Safari. Settings → Storage shows the origin total and Mudrak's own share (§8.4).

---

## 4. Key decisions (approaches considered)

| # | Decision | Chosen | Considered and rejected |
|---|---|---|---|
| D1 | UI stack | Vanilla TypeScript, Vite, plain CSS. Port gati-chitra's tokens, components, chrome, splitter, dialogs, service worker and checks. | **React + Tailwind (v1 spec):** Tailwind duplicates gati-chitra's tokens; React adds about 45 KB gzip to a budget CodeMirror already mostly fills; and gati-chitra's modules and tests couldn't be reused as-is. **Preact:** workable, but it adds a second UI style across the owner's tools. |
| D2 | Engine integration | typst.ts low-level `createTypstCompiler()` and `createTypstRenderer()`, in one module worker | `$typst` snippet or the all-in-one bundle: they fetch fonts from jsDelivr by default, run on the main thread and give less control. |
| D3 | Engine version | `@myriaddreamin/typst.ts`, `@myriaddreamin/typst-ts-web-compiler` and `@myriaddreamin/typst-ts-renderer` **0.8.0-rc4**, which bundles Typst 0.15.1. It's gated by the M1 tests. If any M1 gate fails because of the RC, pin **0.7.0** (Typst 0.14.2) and record why. Both were published on 2026-11-09. | Staying on 0.7.0 by default. Typst 0.15 has been current since 2026-06-15, and Universe packages are moving to it. |
| D4 | Storage | IndexedDB via `idb`, behind a `ProjectStore` interface with two implementations: `IdbStore` (default) and `FolderStore` (File System Access, Chromium only, §7.5) | Dexie (heavier, and its extras aren't needed); OPFS (no real gain at these sizes); localStorage (too small; used for settings only). |
| D5 | Offline | Port gati-chitra's custom service worker and extend it to three caches (shell, engine, fonts; §8) | vite-plugin-pwa or Workbox (more code, less control over cache names on a shared origin); `coi-serviceworker` (breaks OAuth popups). |
| D6 | Google auth | GIS token client (`google.accounts.oauth2.initTokenClient`). The script loads only after the user opts in: on the first "Connect Google Drive" click, then on idle in later visits (§11.1). | Hand-rolled implicit flow with a callback page: it keeps Google's script out of the origin, so it stays documented as a hardening option, but it has more parts to get wrong. `gapi.auth2` is deprecated. |
| D7 | Drive data model | Mirror the project tree as real Drive files and folders. File identity lives in `appProperties`. Remote changes are detected with `headRevisionId` and `sha256Checksum`. Each file gets a three-way decision (§11.4). | Manifest as source of truth (breaks on a partial sync); one zip per project (no per-file merge, and the files can't be read in Drive). |
| D8 | Zip | fflate's synchronous API inside our own `zip.worker.ts` | jszip (slower and larger); fflate's async API (it spawns `blob:` workers, which the CSP forbids). |
| D9 | Preview | One SVG per page, virtualized, rendered in the worker with `data_selection.js = false` | Canvas (blurry when zooming, no DOM text); one SVG for the whole document (slow on long documents). |

---

## 5. Architecture

```
 Main thread (UI)                               Workers
┌─────────────────────────────────┐  messages  ┌──────────────────────────────────┐
│ src/app  chrome, explorer, tabs │ ─────────▶ │ engine.worker  typst.ts compiler │
│          CodeMirror, preview,   │ ◀───────── │ + renderer, VFS, package         │
│          dialogs, status        │  pages,    │ registry, font registry          │
│ store    typed state + pub/sub  │  PDF bytes,└──────────────────────────────────┘
│ storage  ProjectStore (IDB/FSA) │  diags     ┌──────────────────────────────────┐
│ sync     Drive client + engine  │ ─────────▶ │ zip.worker  fflate (sync API),   │
│          (token in memory only) │ ◀───────── │ path checks, SHA-256 batches     │
└─────────────────────────────────┘            └──────────────────────────────────┘
        │ same-origin fetch            Service worker: shell / engine / fonts caches
        ▼                               (scope = BASE_PATH, never sets COOP/COEP)
  GitHub Pages     packages.typst.org (CORS *, only on package import)
                   Google APIs (only after "Connect Google Drive")
```

**Module layout** (an outline; the task cards list every file)

```
src/core/      types.ts, constants.ts (§14), messages.ts (§14), and pure functions:
               paths, diagnostics, hashing, packages scan, tar reading, outline, fuzzy, share, notices
src/engine/    protocol.ts, engine.worker.ts, compiler.ts, renderer.ts, fonts.ts, registry.ts,
               watchdog.ts, scheduler.ts, client.ts (main-side wrapper)
src/storage/   db.ts, project-store.ts, idb-store.ts, folder-store.ts, store-router.ts, history.ts,
               packages.ts, fonts.ts, kv.ts, locks.ts, sync-records.ts
src/import/    collect.ts, plan.ts, classify.ts, main-file.ts, run.ts, zip-guard.ts, zip-core.ts,
               zip.worker.ts, zip-client.ts
src/sync/      decide.ts (pure), drive-http.ts, drive-client.ts, tokens.ts, layout.ts, sync-engine.ts,
               resolve.ts, backups.ts, remote-projects.ts
src/app/       main.ts, settings.ts, chrome.ts, layout.ts, gis-loader.ts, explorer/*, editor/*,
               preview/*, dialogs/*, status.ts
src/sw/        sw.ts, sw-logic.ts (pure)
scripts/       vite-plugins.ts (SW, CSP, site files), cache-lists.ts, check-dist.mjs, fetch-fonts.mjs,
               font-manifest.mjs, symbols.mjs, make-icons.mjs, make-og.mjs, third-party.mjs
public/        fonts/ (+ LICENSES/), font-packs/ (+ LICENSES/), templates/, icons/, brand/, theme-init.js,
               manifest.webmanifest, about.html, privacy.html
```

Layer rules: `src/core` is pure; `src/engine`, `src/storage`, `src/import`, `src/sync` and `src/sw` never touch `document` or `window`; DOM code lives only in `src/app`. That's why Google's script loader is `src/app/gis-loader.ts`, while the token manager in `src/sync` takes the loaded `google.accounts.oauth2` object as a parameter.

**Edit to preview:**
1. A keystroke updates CodeMirror.
2. The store debounces 400 ms, then saves through `ProjectStore` and sends `updateFile` to the worker.
3. The worker compiles 300 ms after the last update. Only the latest state is compiled.
4. The worker replies with `compiled` (diagnostics, page sizes).
5. The preview asks for the visible pages.
6. Only pages whose SVG changed are replaced in the DOM.

**Worker protocol** (`src/engine/protocol.ts`, exact names):

```ts
type ToEngine =
  | { t: 'init'; module: WebAssembly.Module | string; rendererUrl: string; fontManifestUrl: string }
  | { t: 'openProject'; mainFile: string; files: EngineFile[]; packages: PackageBlob[]; fonts: ArrayBuffer[]; fontKey: string }
  | { t: 'updateFile'; file: EngineFile }          // add or change
  | { t: 'removeFile'; path: string }
  | { t: 'addPackage'; pkg: PackageBlob }
  | { t: 'compile'; reqId: number; mainFile: string; inputs?: Record<string, string> }
  | { t: 'renderPages'; reqId: number; pages: number[] }
  | { t: 'exportPdf'; reqId: number; mainFile: string }
  | { t: 'query'; reqId: number; mainFile: string; selector: string; field?: string };
type FromEngine =
  | { t: 'ready'; typstVersion: string }
  | { t: 'progress'; phase: 'engine' | 'fonts'; loaded: number; total: number }
  | { t: 'compiled'; reqId: number; ok: boolean; ms: number; pages: PageSize[];
      diagnostics: Diagnostic[]; missingPackages: string[] }
  | { t: 'pages'; reqId: number; pages: RenderedPage[] }
  | { t: 'pdf'; reqId: number; bytes: ArrayBuffer }           // transferred
  | { t: 'queryResult'; reqId: number; value: unknown }
  | { t: 'error'; reqId?: number; message: string };
interface EngineFile { path: string; text?: string; bytes?: ArrayBuffer }  // exactly one set
interface PackageBlob { spec: string; tarGz: ArrayBuffer }                  // 'preview/cetz/0.4.2'
interface RenderedPage { index: number; svg: string }
interface EngineProgress { phase: 'engine' | 'fonts'; loaded: number; total: number }
```

`fontKey` identifies the set of project fonts and installed font packs. Fonts can only be added when the compiler initialises, so the worker initialises a new compiler (with the cached module) when an `openProject` brings a different key.

The worker doesn't touch storage. Binary payloads are transferred, not copied.

---

## 6. Typst engine

### 6.1 Loading

1. Import the WASM files with Vite `?url` so their names are content-hashed and sit under `BASE_PATH`.
2. The main thread compiles the compiler module once with `WebAssembly.compileStreaming(fetch(url))`. It wraps the response body in a byte-counting stream to drive the progress UI, and posts the resulting `WebAssembly.Module` to the worker.
3. On a watchdog restart (§6.5), the main thread posts the same module again, so a restart skips both download and compile.
4. M1 checks that posting a module works in Firefox and Safari. If it doesn't, the worker fetches the URL itself (the service worker cache makes that fast). Record the result.
5. Call `init({ getModule, beforeBuild: [disableDefaultFontAssets(), loadFonts(...), withAccessModel(accessModel), withPackageRegistry(registry)] })`, where `accessModel` is a typst.ts `MemoryAccessModel` shared with the registry (§6.4). `getModule` accepts a URL, `Response`, buffer or `WebAssembly.Module`.
6. **typst.ts code (compiler and renderer glue) runs only inside the engine worker.** The page imports typst.ts types, nothing else. The glue contains `new Function(...)` paths (wasm-bindgen's `__wbg_new_no_args_*` and `__wbg_new_with_args_*`) that a page CSP without `'unsafe-eval'` would block. A worker loaded from a same-origin URL doesn't inherit the page's `<meta>` CSP, and GitHub Pages sends no CSP header, so the worker isn't affected while the page CSP stays strict (§12.2).
7. typst.ts must never fetch from jsDelivr. In both 0.7.0 and 0.8.0-rc4 its default font URLs point at `cdn.jsdelivr.net/gh/typst/typst-assets@v0.13.1`.
8. Engine version is one constant: `ENGINE = { tsVersion: '0.8.0-rc4', typstVersion: '0.15.1', assetsTag: 'v0.15.1' }`. An e2e test compiles `#metadata(str(sys.version)) <v>`, queries `<v>` and asserts the result equals `ENGINE.typstVersion`.

### 6.2 Virtual file system

- Map project files at the VFS root: `addSource('/main.typ', text)` for text and `mapShadow('/images/a.png', bytes)` for binaries. Compile with `root: '/'` and `mainFilePath: '/' + mainFile`.
- Updates touch one file each. Use `unmapShadow` on delete and `resetShadow()` plus a full `openProject` on project switch.
- Acceptance: the multi-file template (§9.5) compiles with `#include`, `#import "chapters/x.typ": *`, `#image("images/fig.svg")`, `#bibliography("refs.bib")` and absolute paths (`"/images/fig.svg"`).

### 6.3 Fonts

- **Default set:** the `text` fonts from `typst/typst-assets` at the tag that matches the engine (v0.15.1 for 0.8.0-rc4, v0.14.2 for 0.7.0). That's 17 files: Libertinus Serif ×6, New Computer Modern ×4, New Computer Modern Math ×3, DejaVu Sans Mono ×4. About 9.7 MB raw, 6.4 MB gzip. They're served from `public/fonts/`, with licences in `public/fonts/LICENSES/`.
- **Lazy registration:** `scripts/font-manifest.mjs` runs `createTypstFontBuilder().getFontInfo()` in Node and writes `fonts/manifest.json`. The worker registers the fonts as lazy fonts (`loadFonts([{ info, url }])`), so the first preview downloads only the faces the document uses (typically 0.5–1.5 MB gzip). The service worker fetches the rest for offline use afterwards (§8). M1 verifies lazy fonts work inside the worker. If they don't, preload all 17 and record it.
- **Project fonts:** `.ttf`, `.otf` and `.ttc` files in the project are registered when it opens (see `fontKey`, §5).
- **Optional font packs** (Should), downloaded only on request after showing their size, then stored in IndexedDB:
  - Chinese (Simplified): `NotoSansSC-Regular.otf` (8,331,336 bytes, noto-cjk tag `Sans2.004`) and `NotoSerifSC-Regular.otf` (11,625,800 bytes, tag `Serif2.003`);
  - colour emoji: `NotoColorEmoji.ttf` (10,673,480 bytes, noto-emoji tag `v2.051`).

  They're served from `public/font-packs/` (licences in `public/font-packs/LICENSES/`, all SIL OFL 1.1) and are never in the service worker's lists.
- **System fonts** (Could, Chromium only): typst.ts `preloadSystemFonts` over the Local Font Access API, behind the browser's permission prompt.

### 6.4 Typst Universe packages (new in v2)

- **Our own registry.** A custom `PackageRegistry` in the worker serves `@preview/*` from tarballs that the main thread loads from IndexedDB. Don't use typst.ts `FetchPackageRegistry`: it uses synchronous XHR and has no persistent cache.
- **Before compile.** The main thread scans the project's `.typ` files for `@preview/<name>:<version>` (a pure function in `src/core`) and sends the cached tarballs to the worker.
- **On a miss.** The registry's `resolve()` records misses and they come back as `compiled.missingPackages`. The main thread then fetches `https://packages.typst.org/preview/{name}-{version}.tar.gz` if all of these hold:
  - the browser is online;
  - the setting "Download packages automatically" is on (default on).
  The server sends `Access-Control-Allow-Origin: *` and a 90-day cache (versions are immutable). The main thread stores the tarball, sends it to the worker and recompiles.
- **Dependencies.** After a package is fetched, the zip worker un-gzips it, reads the tar, and scans its `.typ` files for its own `@preview` imports. Those specs are stored with the package (`PackageEntry.imports`), so the closure of cached packages can be computed offline. Recurse, capped at 50 packages and 200 MiB per project.
- **Validation.** A package with any tar entry that has an absolute path, a `..` or empty segment, a backslash or NUL is rejected and never stored (a leading `./` is stripped first; `.` and directory entries are skipped). Cap each package at 30 MiB compressed. Extract under `/@memory/packages/<ns>/<name>/<version>/`.
- **Offline.** A missing package shows `MSG.packageMissing` as a diagnostic, and the project's offline badge reads "Needs internet for N packages" (§8.3).
- **"Make project available offline"** (command palette): fetches every package the project references.
- **Could:** a package browser over Universe's `index.json` (2.5 MB, cached for a day), and `@local/` packages from an imported folder.

### 6.5 Compile scheduling

- Debounce compiles by 300 ms. Ctrl/Cmd+S and the Compile button compile immediately.
- At most one compile runs, with one pending. The pending one is always the latest state.
- **Watchdog:** after 20 s, terminate the worker, restart it with the cached module (§6.1), show `MSG.compileTimeout` and keep the last good pages. After 3 consecutive kills, pause auto-compile and show `MSG.autoCompilePaused`.
- **Memory:** when the engine has `evictCache` (0.8.x), call `evictCache(30)` every 20 compiles.

### 6.6 Diagnostics

- Compile with `diagnostics: 'full'`. Each entry has `{ package, path, severity, range, message }`.
- Parse `range` with a tested parser. Pin its exact format with fixture tests in M1.
- Show diagnostics as CodeMirror lint marks and in the list under the editor (gati-chitra's `#diagnostics-summary` and `#diagnostics` pattern). Each entry shows file:line:col, a severity icon and the message. Clicking opens the file at that position.
- Diagnostics inside packages show `@preview/name:version` and aren't clickable.
- Warnings never block the preview.

### 6.7 Preview

- The worker keeps the compiled document in a renderer session. The main thread receives page sizes in pt and lays out placeholders sized for the current zoom.
- An `IntersectionObserver` requests pages within the viewport ± one screen. The worker returns one SVG string per page with `data_selection: { body: true, defs: true, css: true, js: false }`. The default includes `js: true`; never use it.
- A page's DOM is replaced only if its SVG hash changed. At most 12 pages stay rendered; the rest are placeholders.
- **Scroll anchoring:** keep (page index, offset fraction) across recompiles and zoom changes.
- **Zoom:** fit width (default), fit page, and 25–400 % in steps with +/− and Ctrl/Cmd+wheel. Scale the SVG's width and height, not CSS transforms, so text stays sharp.
- **Links:** one delegated click handler. Internal links (`#…`) scroll the preview. `http:`, `https:` and `mailto:` open in a new tab with `noopener,noreferrer`. Everything else is blocked with `MSG.linkBlocked`.
- **Errors:** the last good render stays visible, with a "N errors" badge that jumps to the diagnostics.
- **First visit:** shows `MSG.engineLoading` with live progress. The editor is usable meanwhile.
- **Dark mode:** an optional "Invert pages" toggle, as a CSS filter on page elements.
- M1 measures whether `renderSvg` with a `window` rect per page or splitting one full SVG is faster, and records the result.

### 6.8 Exports

| Export | Priority | Notes |
|---|---|---|
| PDF of the main file | Must | Worker `format: pdf`. Bytes are transferred and downloaded as `<project-slug>.pdf`. Ctrl/Cmd+Shift+E. |
| Project `.zip` | Must | All files plus `.typst-manifest.json`. |
| Current file (`.typ` or any text file) | Must | |
| PNG pages at 1×, 2× or 3× | Should | The page rasterises the worker's page SVG (`js: false`): `<img src=blob:>` drawn on a canvas, then `toBlob('image/png')`. typst.ts stays in the worker. The scale is clamped so the canvas stays within 16,384 px a side and 268,435,456 px in all. One file, or a zip for several pages. |
| SVG pages | Should | With `js: false`. |
| All projects backup `.zip` | Should | |

Every download goes through `<a download>` with an object URL that's revoked afterwards. The app never navigates to a `blob:` or `data:` URL (§12.2).

---

## 7. Projects, files, local import and export

### 7.1 Projects and files

- Create, rename, duplicate and delete projects, files and folders. Empty folders are kept.
- Deleting moves items to Trash, which keeps them for 30 days and offers Restore.
- "Set as main file" chooses the entry point. The main file is tagged "main" in the tree.
- Text files open in CodeMirror. Images open in an image viewer (`<img src=blob:>`, never inline markup). Other binaries show size and type, with Download.
- **Main-file detection on import:**
  1. `main.typ` at the root;
  2. otherwise the `[template]` table of `typst.toml`: its `entrypoint` joined to its `path`, if that file exists;
  3. otherwise the only root `.typ` file;
  4. otherwise the first root `.typ` in alphabetical order;
  5. otherwise the shallowest `.typ` file anywhere, alphabetical among equals;
  6. otherwise none, and the Explorer asks the user to choose.
- Autosave: every edit is saved locally 400 ms after the last keystroke. The status bar shows `MSG.savedLocally`. Ctrl/Cmd+S saves immediately, compiles, and queues a Drive sync when sync is on.
- Each open tab keeps its own `EditorState`, so undo history survives tab switches.

### 7.2 Local import (core requirement)

| Method | Browsers |
|---|---|
| Import files… (`<input type=file multiple>`) | All |
| Import folder… (`<input type=file webkitdirectory>`) | Desktop browsers; hidden where unsupported |
| Import .zip… | All |
| Drag and drop files or folders onto the Explorer or the window (`webkitGetAsEntry()`, recursive) | All desktop |
| Paste or drop an image into the editor: saved to `assets/pasted-<timestamp>.png` and `#image("…")` inserted at the cursor | All |
| Open local folder (live, §7.5) | Chromium desktop |
| OS file handler for `.typ` and `.zip` (installed PWA, `file_handlers` in the manifest, as gati-chitra does for `.mmd`) | Chromium desktop |
| Share link `#share=…` (§9.4) | All |

**Pipeline** (`src/import/`; heavy steps run in `zip.worker.ts`):

1. **Collect** entries as `{ path, size, read() }` without reading content.
2. **Normalize paths:**
   - `\` → `/`; strip a leading `./`; Unicode NFC.
   - When a folder is imported, strip its top-level folder and use that folder's name as the project name.
3. **Reject paths that are:**
   - absolute (`/…`, `C:…`);
   - contain `..`, empty segments, control characters or NUL;
   - longer than `LIMITS.maxPathChars`, deeper than `LIMITS.maxPathDepth`, or have a segment longer than `LIMITS.maxNameChars`;
   - duplicates that differ only by letter case.
4. **Skip:** `.git/`, `node_modules/`, `__MACOSX/`, `._*`, `.DS_Store`, `Thumbs.db`, `desktop.ini`.
5. **Enforce limits before reading bytes** (`File.size`, and zip central-directory sizes through fflate's `unzip` filter): per-file, per-project and file-count limits, plus the zip-bomb rules in §14.
6. **Classify:**
   - text if the extension is in `TEXT_EXT`, or if the extension is unknown and the file is ≤ 1 MiB, valid UTF-8 and has no NUL;
   - otherwise binary;
   - a text file over `LIMITS.maxEditableTextBytes` is stored as binary (not editable).
7. **Hash** each file with SHA-256 (`crypto.subtle`, lowercase hex).
8. **Write atomically:** files are written in IndexedDB transactions, and the project record is created last. On any failure, the partial data is deleted and the user sees the error.
9. **Post-import:**
   - detect the main file;
   - register project fonts;
   - scan for packages and prefetch them if online;
   - request persistent storage (§8.4).
10. **Import report** dialog. It lists:
    - files imported and total size;
    - files skipped, each with its reason (`MSG.skip*`);
    - the detected main file, with a "Change" option;
    - packages and whether each is cached;
    - fonts found;
    - an offline-ready verdict.

If a name already exists when importing into an existing project, ask: Replace, Keep both, or Skip, with "apply to all".

### 7.3 "Works offline after loading" (core requirement)

A project is offline-ready when all of these hold:
- the shell, engine, default-font and tools caches are complete (§8);
- every referenced package is in IndexedDB;
- project fonts are stored.

The Explorer shows the badge on each project, and the status bar shows it for the current one. Prefetching starts right after import when online. When the import happens offline, the badge lists exactly what's missing.

### 7.4 Local export

Covered by §6.8. "Download project" from the project menu equals the project `.zip`.

### 7.5 Live local folder (Chromium, Should)

- `showDirectoryPicker({ mode: 'readwrite' })`. Store the handle in IndexedDB. On reopen, call `requestPermission()` from a click.
- Files are read with the same validation as §7.2. Edits are written back with `createWritable()` after the 400 ms debounce.
- **External changes:**
  - On window focus, and every 5 s while visible, compare `lastModified` and size of known files and rescan the folder for added or deleted files.
  - An externally changed file with no local edits reloads.
  - A file changed on disk and here opens the conflict dialog, with "disk" in place of "Drive".
- Local history (§9.3) still applies. Drive sync works for these projects through the same `ProjectStore` interface.
- Firefox and Safari don't support this API; the item is hidden there.

### 7.6 Capability matrix

| Capability | Chrome/Edge | Firefox | Safari |
|---|---|---|---|
| Import files/folder/zip, drag-drop, paste | Yes | Yes | Yes |
| Live local folder (File System Access) | Yes (desktop) | No | No |
| Install as app | Yes | Varies | Add to Dock / Home Screen |
| File handlers | Yes (installed) | No | No |
| Persistent storage | Usually granted | Prompt | In the Safari browser, a 7-day cap applies; Dock/Home Screen apps are effectively exempt (§8.4) |

Every unsupported item is hidden, never shown disabled without explanation.

---

## 8. Offline and PWA

### 8.1 Service worker (port gati-chitra's `src/sw/` and `swPlugin`)

| Cache | Contents | Filled |
|---|---|---|
| `mudrak-shell-<buildId>` | `index.html`, `404.html`, JS/CSS chunks, icons, manifest, templates, `about.html`, `privacy.html` (never `.wasm`, `fonts/` or `font-packs/`) | At install (small) |
| `mudrak-engine-<engineId>` | compiler and renderer `.wasm` | At first use (cache-first), and ensured by "warm offline" |
| `mudrak-fonts-<fontsId>` | default font files and `fonts/manifest.json` | Lazily, and ensured by "warm offline" |
| `mudrak-tools-<toolsId>` | every other `.wasm`: lazily loaded tools such as the formatter (added 2026-12-09, M4-C1, so a tool update doesn't download the engine again) | At first use, and ensured by "warm offline" |

- The ids are hashes of each list's URLs and file contents, computed at build time. An app deploy changes only `buildId`, so the engine, fonts and tools are reused.
- **activate:** delete only caches whose name starts with `mudrak-` and isn't current. Never touch other apps' caches on a shared origin.
- **fetch:**
  - Same-origin GET inside the scope only. The SW answers only navigations to Mudrak's own `index.html` and URLs in its four cache lists; everything else passes through. Its scope is `/Mudrak/`, so other ucorz apps' URLs never reach it.
  - Navigations are network-first with a 3 s timeout, falling back to the cached `index.html`.
  - Everything else in the four caches is cache-first.
  - Cross-origin requests bypass the SW. Packages and Google responses are data and go to IndexedDB, not Cache Storage.
- **Messages:**
  - `{ type: 'skipWaiting' }`.
  - `{ type: 'warmOffline' }`: fetch any missing engine, font or tool URLs (the list is embedded at build) and post `{ type: 'warmProgress', done, total }` to clients.
- The SW registers in production only (`?sw=1` turns it on for tests, as in gati-chitra). `sw.js` stays ≤ 6 KB gzip.

### 8.2 Updates

A new version shows `MSG.updateReady` with a Reload button, which sends `skipWaiting`. It never reloads by itself while a compile, import or sync is running.

### 8.3 Offline-ready indicator

The status bar shows one of three states:
- `MSG.offlineReady`;
- `MSG.offlinePreparing(pct)`;
- `MSG.offlineNeedsPackages(n)`.

"Warm offline" starts automatically after the first successful compile.

### 8.4 Storage durability

- Call `navigator.storage.persist()` after the first project is created or imported. Show the result in Settings → Storage, with the origin total from `navigator.storage.estimate()` (shared by every ucorz app) and Mudrak's own share, summed from its stores.
- **Safari:** WebKit deletes script-writable storage (IndexedDB, localStorage, SW registrations) after 7 days of Safari use without a visit to the site. Apps added to the Dock or Home Screen keep their own day counter, so they're effectively exempt.
  - On Safari, when persistence isn't granted, show `MSG.safariEviction` once per week.
  - Suggest Add to Dock / Home Screen and Drive backups.
- **Backup reminder** (Should): if a project changed in the last 7 days and has had no backup, export or sync in 7 days, show a gentle reminder in the dock.
- **IndexedDB unavailable or quota exceeded:** fall back to an in-memory store with `MSG.storageBlocked`, or show `MSG.storageFull`. Never leave a half-written project.

### 8.5 Multi-tab safety

- Web Locks: `navigator.locks.request('mudrak:project:<id>', { ifAvailable: true })`. A second tab opens the project read-only with `MSG.otherTab` and an "Edit here instead" button, which steals the lock (`steal: true`).
- Only the tab holding `mudrak:sync` runs Drive sync.
- A `BroadcastChannel('mudrak')` keeps project lists and settings fresh across tabs.

---

## 9. Editor and workspace features

### 9.1 Editor (CodeMirror 6)

- **Must:**
  - Typst highlighting with `codemirror-lang-typst` 0.6.0, using its WASM-free Lezer entry (`import { typst_lezer } from 'codemirror-lang-typst/lezer'`, Typst 0.15 grammar), lazy-loaded like gati-chitra's Mermaid language.
  - Line numbers; bracket matching; auto-close for `[ ( { " $`; comment toggle.
  - Search and replace; undo and redo; lint from diagnostics.
  - Wrap toggle in the corner strip, as gati-chitra does.
- **Should:**
  - Autocomplete for project file paths inside `image()`, `include`, `import`, `read()` and `bibliography()`.
  - Autocomplete for cached and known package specs (`@preview/name:version`).
  - Autocomplete for `sym.*` names.
  - Snippets: heading, figure, table, equation, import, show rule.
  - Typst formatter (`@typstyle/typstyle-wasm-bundler` 0.15.3, lazy, Alt/Option+Shift+F). Its entry imports the `.wasm` as an ES module, which Vite doesn't support without a plugin, so the app instantiates the `.wasm` itself with the package's `typstyle_wasm_bg.js` glue as the import object.
  - Bold and italic shortcuts.
  - Spellcheck toggle (the browser's own spellchecker).
- **Could:**
  - Vim keymap (lazy).
  - Semantic highlighting from typst.ts `getSemanticTokens()`.
  - Preview-to-source jump, only if the installed typst.ts exposes source positions.

### 9.2 Navigation

- **Should:**
  - Command palette (Ctrl/Cmd+Shift+P, F1).
  - Quick open (Ctrl/Cmd+P).
  - Find in project, with a results list (Mod+Shift+F).
  - Outline tab: headings parsed from the source across the include tree; clicking jumps to the source line.
  - Symbol picker: searchable, inserts `sym.x`. Its data is generated by `scripts/symbols.mjs` from the `codex` crate's `src/modules/sym.txt` for the engine's Typst version (codex 0.3.0 for Typst 0.15.1, read from Typst's `Cargo.lock`; Apache-2.0) and committed as JSON. Deprecated symbols are left out.
- **Could:**
  - Draw-a-symbol search (`detypify-service`; heavy, lazy, opt-in).

### 9.3 Safety nets

- **Must:** Trash with 30-day retention.
- **Should:**
  - Local history per file. A version is saved:
    - at most every 2 min while editing;
    - on every Ctrl/Cmd+S;
    - before any restore, conflict resolution or sync overwrite.
  - History keeps 50 versions or 30 days per file. A diff view (`@codemirror/merge`, read-only) offers Restore.
- **Must:** Safe mode. After two crashed startups in a row, open without auto-compile and auto-sync, so the user can export data. Detection: a localStorage counter goes up at boot and resets 10 s after the app reports ready.

### 9.4 Sharing and presenting

- **Should:** share link for single-file documents.
  - The source is compressed with `CompressionStream('deflate-raw')` and base64url-encoded into `#share=…`. It's capped at `LIMITS.shareMaxChars`, and at `LIMITS.shareMaxBytes` after inflating; inflation stops at that cap.
  - It always opens as a new project named "Shared document". Shared projects are never auto-synced.
- **Should:** Present mode. Full screen, one page at a time, arrows, space and PageUp/PageDown, Esc to exit. Port gati-chitra's present pattern.

### 9.5 Templates (Must)

- Built-in and package-free, so they work offline on first visit:
  - Academic Paper (with `refs.bib` and a figure);
  - Resume/CV;
  - Math Notes;
  - Formal Letter;
  - Slides (16:9, works with Present);
  - Thesis (multi-file: `main.typ`, `chapters/*.typ`, `images/`, `refs.bib`).
- First launch creates "Academic Paper", so the first screen shows a compiled document.
- Could: "Save project as template".

### 9.6 Keyboard shortcuts ("Mod" is Ctrl on Windows/Linux and Cmd on macOS)

| Keys | Action |
|---|---|
| Mod+S | Save now, compile, queue sync |
| Mod+Shift+E | Export PDF |
| Mod+P | Quick open |
| Mod+Shift+F | Find in project |
| Mod+Shift+P, F1 | Command palette |
| Mod+F / Mod+H | Find / Replace |
| Mod+/ | Toggle comment |
| Mod+B / Mod+I | Wrap selection in `*…*` / `_…_` |
| Mod+Enter | Compile now |
| Mod+\\ | Toggle Explorer |
| Alt/Option+Shift+F | Format document |
| F2 | Rename (tree focus) |
| ? | Help and shortcuts (when not typing) |

---

## 10. UI design system: match gati-chitra exactly

Port these files and keep their values: `src/app/tokens.css`, `chrome.css`, `shell.css`, the button, pill, switch, dialog and corner-strip rules from `style.css`, `chrome.ts`, `scheme.ts`, `splitter.ts`, `dialogs.ts`, `install-prompt.ts`, `sw-register.ts`, and `public/theme-init.js`.

**Tokens** (from gati-chitra `tokens.css`):

| Token | Light | Dark |
|---|---|---|
| `--body-background` | `#f5f5fa` | `#303030` |
| `--card-background` | `#ffffff` | `#424242` |
| `--card-background-muted` | `#f7f7fb` | `#3a3a3a` |
| `--text-main` / `--text-body` / `--text-muted` | `#111418` / `#4f5660` / `#6b7079` | `#ffffffeb` / `#ffffffbf` / `#ffffff99` |
| `--border` / `--line` | `#8c8c91` / `--border` at 45 % | `#8e8e8e` / derived |
| `--accent` / `--accent-text` | `#34495e` / `#ffffff` | `#ecf0f1` / `#111418` |
| `--focus-ring` | `#3b82f6` | `#8ab4ff` |
| `--danger` / `--success` | `#b4232c` / `#1f7a3a` | `#ff9a9f` / `#8fe0a6` |
| Radii | card 10px, control 8px, tag 4px | same |
| Fonts | UI: Lato (self-hosted `@fontsource/lato`); code: `ui-monospace` stack | same |

The theme lives in `data-scheme` on `<html>`, set before first paint by `theme-init.js` using the `StackColorScheme` key. On `ucorz.github.io` the key keeps the scheme in step across ucorz apps, but no longer with the `u77w41.github.io` sites. `theme-init.js` and `scheme.ts` port unchanged.

**Header** (gati-chitra's slim 48px row):
- The ucorz logo and "Mudrak" on the left.
- Icon-only buttons on the right, each name shown on hover or focus (`.action-label`):
  - Install;
  - Help;
  - My Other Tools (dropdown: a "ucorz apps" group as they ship, then Gati-chitra, Diff Checker, ANURUP);
  - Hire Me (`https://u77w41.github.io/resume/`);
  - Support my work (`https://u77w41.github.io/support-my-work/`, hidden below 768px as in gati-chitra);
  - the sun/moon glide switch.
- No footer, matching gati-chitra.

**Branding assets:**
- Logo: the ucorz logo. The owner supplies it as `public/brand/ucorz.svg`, plus a square 120×120 PNG for Google's consent screen. Until then, use a placeholder.
- App icon and favicon: Mudrak's own mark, so its tabs and installed app stand apart from other ucorz apps. Draw it in the shared ucorz tile style taken from gati-chitra's favicon decision: a rounded `#34495e` tile with an `#ecf0f1` mark, which stays legible in dark tabs.
- `public/about.html`: a static, script-free page with the ucorz logo, the name "Mudrak", what it does, a link to `privacy.html` and an "Open Mudrak" link. Google's brand verification wants the app name and a privacy link on the home page, so this page is the OAuth home page (§18).
- `manifest.webmanifest`: `name` and `short_name` "Mudrak"; description "Write, preview and export Typst documents in your browser. Works offline."; `start_url` and `scope` `./`; `file_handlers` for `.typ` and `.zip`.
- Icons and OG image from the ported `make-icons.mjs` and `make-og.mjs`.
- Canonical URL `https://ucorz.github.io/Mudrak/`. JSON-LD `SoftwareApplication` and the author and site-name meta as in gati-chitra.
- About and the README say Mudrak is an independent project, not affiliated with Typst GmbH.
- Outside this plan: add Mudrak to the "My Other Tools" list in gati-chitra, Diff Checker and ANURUP.

**Workspace** (fixed-height studio shell on screens ≥ 768px; phones scroll):

```
+------------------------------------------------------------------------------------+
| [logo] Mudrak                   Install  Help  Tools  Hire me  Support  (sun|moon) |
+--------------------+----------------------------------+----------------------------+
| My paper        [v]‖ main.typ * | intro.typ     [fmt] ‖ [< 3/12 >]  [fit][page][>] |
|[Files|Outline|Sync]‖ 1  #set page(paper: "a4")        ‖       +------------+       |
| [+file][+dir][in]  ‖ 2  = Introduction                ‖       |   page 3   |       |
| v chapters         ‖ 3  #lorem(40)                    ‖       |            |       |
|     intro.typ      ‖                                  ‖       +------------+       |
|   main.typ  (main) ‖                     [Wrap text]  ‖ [Invert]       [- 100% +]  |
|   refs.bib         ‖ 2 errors, 1 warning              ‖----------------------------|
|                    ‖  main.typ:12:5  unknown variable ‖ Sync & export  (Synced)    |
|                    ‖ Ln 4:9 | Typst 0.15.1 | 84 ms    ‖   [backup][share][Export]  |
+--------------------+----------------------------------+----------------------------+
```

- **Cards:** `--card-background`, radius 10px, `--shadow-l1`, `--line` dividers, one surface per panel (gati-chitra's "minimal studio skin").
- **Splitters** use `role="separator"`, resize with the keyboard (arrows ±16px, Home/End), reset on double-click, and remember their sizes in localStorage.
- **Explorer** (default 248px, 180–420px, collapsible):
  - Project switcher at the top.
  - Segmented pill toggle `Files | Outline | Sync`. The active option shows icon and label; inactive options show the icon only (gati-chitra's editor-tabs toggle).
  - Header icons: New file, New folder, Import (menu: Files…, Folder…, Zip…, Open local folder…), Templates.
  - The tree follows the ARIA tree pattern: keyboard navigation, inline rename, a context menu and drag-to-move.
- **Editor:**
  - File tabs.
  - CodeMirror colours come from the `--hl-*` tokens: keyword → `#let/#set/#show/#import`, string, comment, operator, `--hl-id` → function calls, `--hl-property` → labels and references.
  - The diagnostics summary and list sit under the editor.
  - Status bar: Ln/Col · approx. words · Typst version · compile ms · save state · offline state.
- **Preview:**
  - Pages stacked on `--card-background-muted` with `--shadow-l1`.
  - Floating corner groups, as on gati-chitra's canvas: top-left page navigation, top-right Fit width, Fit page and Present, bottom-left Invert, bottom-right zoom.
- **Dock** under the preview (collapsible and remembered, like "Animation & theme"):
  - Title "Sync & export", the `aria-live` message slot and the sync status pill.
  - Icons on the right: Backup, Share, and Export. Export is the only filled (accent) button in the app.
- **Phones (< 768px):** tabs `Files | Editor | Preview` styled like gati-chitra's "Canvas | Editor" tabs. One panel shows at a time; the editor is a fixed 60dvh.
- **Dialogs:** native `<dialog>` with gati-chitra's header and ✕. Export, Templates, Help & Shortcuts, Settings, Import report, Conflicts, Backups, Storage, Command palette.
- **Icons:** inline SVG in a 24 viewBox, `stroke-width 2`, round caps and joins, 18px, `currentColor`. Each has an `aria-label` and a `title` with its shortcut.

**Accessibility (Must):**
- axe finds zero WCAG 2.1 A/AA violations in the main states: empty project, editing with errors, each dialog open, the phone layout, dark scheme.
- Contrast: text ≥ 4.5:1, UI ≥ 3:1 (`tests/support/contrast.ts`).
- Everything works by keyboard. Focus is visible (`--focus-ring`). Dialogs trap focus and give it back on close.
- Compile and sync status are announced through `aria-live`. Reduced motion is respected.

---

## 11. Google Drive sync and backups

### 11.1 OAuth

- **Scope:** `https://www.googleapis.com/auth/drive.file` only. Google classes it as recommended and non-sensitive. Access is per file: only files this app created, or files the user picked with the Google Picker.
- **Client ID:**
  - Read `VITE_GOOGLE_CLIENT_ID` at build time.
  - Settings can override it, stored in localStorage as `mudrak:v1:googleClientId`.
  - Validate against `^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$`.
  - Show the current origin with a Copy button and `MSG.addOrigin`.
  - Changing the ID shows `MSG.clientIdChange`. Drive limits each app to its own files, so projects created under the old ID become invisible.
  - A build with a valid built-in ID hides the override, the origin and `MSG.addOrigin` from Settings unless an override is already stored, so that it can be cleared (owner's decision, M6-H4).
- **Token flow:**
  1. The first click on "Connect Google Drive" injects the GIS script `https://accounts.google.com/gsi/client` and changes the button to "Continue with Google". Never load it at startup for users who haven't opted in.
  2. `initTokenClient({ client_id, scope, callback, error_callback })`.
  3. The second click calls `requestAccessToken()` synchronously inside the click handler. Loading a script between a click and the popup can use up the browser's user-activation window, and Safari is the strictest, so popup blockers would stop the popup.
  4. After a successful connect, store `mudrak:v1:driveOptIn = true`. On later visits GIS loads once the page is idle, so "Reconnect" needs one click. Disconnect clears the flag.
- **Token storage:** in memory only, with `expiresAt = now + expires_in − 120 s`.
- **Expiry:**
  - Before every Drive call, check `expiresAt`. On expiry or a 401, switch to `Reconnect needed` and keep queuing.
  - A "Reconnect" click calls `requestAccessToken({ prompt: '' })`.
  - Local edits are never lost; they're already in local storage.
- **Popup closed or blocked** (`error_callback`): show `MSG.popupClosed` and stay `Not connected`.
- **Disconnect:** revoke the token (`google.accounts.oauth2.revoke`) and forget it.
- **Account:** show the connected account from `about.get?fields=user(displayName,emailAddress)` if `drive.file` allows it; otherwise show nothing.

### 11.2 Drive layout

```
Mudrak/                                appProperties tsRole=root
  Projects/                            tsRole=projects
  Projects/<Project name>/             tsRole=project, tsProject=<id>
  Projects/<Project name>/…tree…       folders: tsRole=folder, tsProject=<id>
                                       files:   tsRole=file, tsProject=<id>, tsFile=<fileId>
  Projects/<Project name>/.typst-manifest.json   tsRole=manifest
  Backups/                             tsRole=backups
  Backups/<project-slug>/              tsRole=backup-folder, tsProject=<id> (or _all)
  Backups/<project-slug>/backup-<slug>-<YYYY-MM-DDTHH-mm-ssZ>.zip   tsRole=backup, tsProject=<id>
```

- Find the root with `q=appProperties has { key='tsRole' and value='root' } and trashed=false`. Cache its id; create it if missing.
- **`appProperties` hold ids only.** Each property is limited to 124 bytes including the key, so never store paths there.
- **`.typst-manifest.json`** `{ schema: 1, projectId, name, mainFile, typstVersion, appVersion, updatedAt, files: [{ fileId, path, sha256, size, modifiedAt }] }`:
  - Written last in each successful sync pass.
  - Used to restore project metadata on a new device and as a quick integrity check.
  - File identity always comes from `appProperties`.
- **Visibility limit (`drive.file`):** files a user adds to these folders through Drive itself are invisible to the app.
  - Picking a folder in the Picker grants access to the folder object only, not to the files already inside it.
  - "Import from Drive" (Could) therefore uses the Google Picker with multi-select of files, or a backup `.zip`.
  - The Picker adds `https://apis.google.com` and a `docs.google.com` frame to the CSP, plus an API key and app ID. Ship it off by default, behind a `DECISIONS.md` entry.
- **A new device:** after connecting, list projects (query `appProperties has { key='tsRole' and value='project' }`) and offer "Download". The project becomes a synced local project. This works because `drive.file` access belongs to the app and the user, not to one device.

### 11.3 REST calls (fetch, `https://www.googleapis.com`)

| Purpose | Call |
|---|---|
| List a project | `GET /drive/v3/files?q=appProperties has { key='tsProject' and value='<id>' } and trashed=false&fields=nextPageToken,files(id,name,mimeType,parents,size,modifiedTime,headRevisionId,md5Checksum,sha256Checksum,appProperties,trashed)&pageSize=1000` |
| Create (≤ 5 MiB) | `POST /upload/drive/v3/files?uploadType=multipart&fields=…` |
| Create or update (> 5 MiB) | resumable upload session (`uploadType=resumable`) |
| Update content | `PATCH /upload/drive/v3/files/<id>?uploadType=multipart&fields=…` |
| Download | `GET /drive/v3/files/<id>?alt=media` |
| Rename or move | `PATCH /drive/v3/files/<id>?addParents=…&removeParents=…` body `{ name }` |
| Delete | `PATCH /drive/v3/files/<id>` body `{ trashed: true }` (recoverable in Drive's bin) |

- Always send a minimal `fields` list.
- **Retry** on 429, 500, 502, 503 and 504, and on 403 with `rateLimitExceeded` or `userRateLimitExceeded`. Use exponential backoff from 1 s to 32 s with full jitter, at most 6 attempts.
- **Idempotent creates.** Before creating, look the file up by `tsFile`, so a retried create never makes a duplicate.

### 11.4 Sync engine

**Per-file state** in IndexedDB (§15): `driveFileId`, `localHash` (SHA-256 of local content), `lastSyncedHash`, `remoteRevision` (the `headRevisionId` at last sync) and `remoteModifiedTime`.

**Decision function** `decide(base, local, remote)` in `src/sync/decide.ts` is pure and covered by a truth-table test:
- "Local changed" means `localHash ≠ lastSyncedHash`.
- "Remote changed" means `headRevisionId ≠ remoteRevision`.
- When content must be compared, use `sha256Checksum` (hex, compared case-insensitively), or download the file and hash it when that field is missing.

| Local | Remote | Action |
|---|---|---|
| unchanged | unchanged | none |
| changed | unchanged | push |
| unchanged | changed | pull (save the local version to history first) |
| changed | changed, same content | adopt the remote revision, mark synced |
| changed | changed, different | **conflict** |
| new (no record) | absent | create remotely |
| absent | new (unknown `tsFile`) | create locally |
| deleted (tombstone) | unchanged | trash remotely |
| deleted | changed | **conflict** (deleted here, changed on Drive) |
| unchanged | trashed or missing | move local to Trash |
| changed | trashed or missing | **conflict** (changed here, deleted on Drive) |
| deleted | trashed or missing | drop the record |

**Renames and moves** are matched by `tsFile` id. A path change on only one side is applied to the other. Path changes on both sides: the local path wins, and the user is told. Renaming a project renames its Drive folder; identity stays in `tsProject`, so two projects with the same name never mix.

**Triggers:**
- "Sync now".
- Ctrl/Cmd+S.
- Auto-sync 5 s after the last save (setting, default on for synced projects).
- Coming back online.
- Window focus, when the last sync was more than 60 s ago.

**Per-project opt-in:** "Sync this project to Drive" defaults to off. A local-only project never touches Drive.

**Status pill:** `Not connected`, `Synced`, `Syncing…`, `Changes not synced`, `Offline`, `Conflict`, `Reconnect needed`, `Sync error`. Each one has a tooltip with the last sync time.

**Conflict dialog:**
- Lists every conflicting file.
- Text files get a side-by-side diff (`@codemirror/merge`); images get thumbnails; other files show size and date.
- Per-file choices, plus "Apply to all":
  - **Keep Local:** overwrite Drive. Drive keeps its revision history.
  - **Keep Drive Version:** overwrite local, after saving the local version to history.
  - **Keep Both (Save Copy):** save Drive's version as `<name> (Drive copy YYYY-MM-DD HHmm).<ext>` and sync both.
- Nothing syncs for a conflicted file until it's resolved.

### 11.5 Snapshot backups

- **"Create Backup Snapshot"** zips the active project (or all projects) in `zip.worker.ts`.
  - The zip holds the project tree plus `backup.json` `{ app, appVersion, typstVersion, createdAt, files: [{ path, sha256, size }] }`.
  - It's named `backup-<slug>-<YYYY-MM-DDTHH-mm-ssZ>.zip` (no colons) and uploaded to `Backups/<slug>/`. An all-projects backup is `backup-all-<YYYY-MM-DDTHH-mm-ssZ>.zip` in `Backups/_all/`.
  - The same zip can be downloaded locally.
- **Backups list** in the Sync tab: date, size, Restore, Download, Delete.
- **Restore:**
  1. Download the zip.
  2. Verify every hash against `backup.json`.
  3. Import it as a new project, "<name> (restored YYYY-MM-DD)". Never overwrite in place.
- **Retention:** keep the newest `BACKUP.retention` per project and trash older ones after the user confirms this once in Settings.
- **Could:** passphrase encryption with AES-GCM-256, the key derived by PBKDF2-SHA-256 with 600,000 iterations and a random 16-byte salt. Shown with `MSG.encryptionWarning` (a lost passphrase means a lost backup).

---

## 12. Security and privacy

### 12.1 Threat model

- **Assets:** the user's documents; the Drive access token and what it can reach.
- **Threats:**
  - a malicious imported project, zip, share link, package or font;
  - script injection through the preview;
  - other ucorz apps on the shared origin (each follows the suite rules, §3.1);
  - supply-chain compromise of npm packages or GitHub Actions;
  - clickjacking;
  - data loss through storage eviction or sync bugs.

### 12.2 Controls (Must)

1. **CSP meta tag**, injected only into production builds by a Vite plugin. Vite's dev server needs a looser policy for its HMR websocket and injected styles. The tag is the first element in `<head>`. `check:dist` asserts:
   - the exact policy string;
   - no inline `<script>` and no `on*=` attributes in any emitted HTML (`theme-init.js` stays an external file, as in gati-chitra). The one exception is a `<script type="application/ld+json">` data block in `index.html`, which browsers never run.

   ```
   default-src 'self';
   script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client;
   style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;
   img-src 'self' data: blob:;
   font-src 'self';
   connect-src 'self' https://packages.typst.org https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com/gsi/;
   frame-src https://accounts.google.com/gsi/;
   worker-src 'self';
   manifest-src 'self';
   object-src 'none';
   base-uri 'none';
   form-action 'none'
   ```

   - `'unsafe-inline'` for styles is needed because typst.ts SVG output and CodeMirror inject styles.
   - Scripts never get `'unsafe-inline'` or `'unsafe-eval'`. That also blocks `javascript:` URLs and inline event handlers.
   - Google paths are exact paths, not whole hosts, which limits JSONP-style bypasses.
   - The e2e suite listens for `securitypolicyviolation` events and fails on any violation in any test.
   - The CSP-violation test settles the final `connect-src` list (for example the revoke endpoint). Each entry has a `DECISIONS.md` line.
   - Workers loaded from same-origin URLs don't inherit this page policy, and GitHub Pages can't send a header for them. So workers run only bundled code: no `importScripts` or dynamic `import()` of anything but our own chunks, and network access only through the allowlisted helpers.
2. **Preview hardening:**
   - `data_selection.js = false` (§6.7);
   - the delegated link guard with a scheme allowlist;
   - the CSP.
   No per-render sanitizer runs, for speed. A fixture test proves that `#link("javascript:alert(1)")[x]` and an SVG image containing `<script>` and `onload` run nothing.
3. **Never navigate to user content.** No `window.open` or `location` change to a `blob:` or `data:` URL made from user files. A `blob:` URL inherits the site's origin, so an uploaded HTML file opened that way would run as the app. Images display only through `<img>`. Downloads use `<a download>` with type `application/octet-stream` for user files.
4. **Import, zip, tar and share-link limits and path rules** (§7.2, §14). Zip bombs are caught by the declared-size checks and a per-entry ratio limit before inflating.
5. **Tokens:**
   - in memory only; minimal scope;
   - GIS loaded lazily;
   - revoked on Disconnect;
   - no refresh tokens, no client secret;
   - never logged or put in error text.
6. **Frame-busting** (because `frame-ancestors` is unavailable): if `window.top !== window.self`, show `MSG.framed`, disable Drive and destructive actions, and don't load GIS.
7. **Namespacing on a shared origin:**
   - IndexedDB database `mudrak`;
   - localStorage keys `mudrak:v1:*`;
   - caches `mudrak-*`;
   - lock and channel names `mudrak:*`.
8. **Privacy:**
   - no analytics, cookies or trackers;
   - no CDNs: Lato, fonts, WASM and libraries are all bundled;
   - document content leaves the device only for the user's own Drive (opt-in);
   - package downloads tell packages.typst.org the package name and the user's IP;
   - no remote error reporting. "Copy diagnostic info" puts versions, browser and the last error on the clipboard for a GitHub issue.
9. **Supply chain:**
   - Exact pins, committed lockfile, `npm ci`.
   - `ignore-scripts=true` in `.npmrc`; any needed install step runs explicitly in CI, recorded.
   - `npm audit --omit=dev --audit-level=high` in CI.
   - Dependabot weekly for npm and GitHub Actions.
   - Actions pinned to full commit SHAs with a version comment.
   - Workflow `permissions: contents: read`, with `pages: write` and `id-token: write` only on the deploy job.
10. **SECURITY.md:** adapt gati-chitra's custom policy (private reporting, scope, built-in defences, known limits). **PRIVACY.md** and `public/privacy.html` describe the data table in §12.4. Google's OAuth branding needs a privacy page.

### 12.3 Known limits (state them in SECURITY.md)

- No `frame-ancestors` and no CSP reporting. Frame-busting is a mitigation, not a guarantee.
- `style-src 'unsafe-inline'` is required.
- Future ucorz apps share Mudrak's origin, so a bug in any of them could reach Mudrak's IndexedDB and OAuth origin. The suite rules (§3.1) are the defence: every ucorz app meets the same baseline.
- GIS is third-party code running in the page once the user connects Drive.
- Workers have no CSP: GitHub Pages can't send headers, and same-origin workers don't inherit the page's `<meta>` policy. The engine worker therefore runs only bundled code (§12.2).

### 12.4 Data table (for SECURITY.md and privacy.html)

| Data | Where it goes |
|---|---|
| Project files, history, trash | This browser's IndexedDB, or the user's folder in live-folder mode |
| Settings | This browser's localStorage |
| Packages | Downloaded from packages.typst.org on first use, then stored in IndexedDB |
| Google access token | Memory only; gone when the tab closes |
| Synced projects and backups | The user's own Google Drive, in folders this app created |
| Share links | Inside the URL after `#`; never sent to a server, but kept in browser history and wherever the link is pasted |

---

## 13. Performance budgets

| Budget | Value | Checked by |
|---|---|---|
| Initial JS (gzip) | ≤ 155 KB (150 KB until 2026-12-09; owner's decision, DECISIONS.md M4-B1) | `check:dist` |
| Any lazy JS chunk (gzip) | ≤ 80 KB | `check:dist` |
| `engine.worker` JS chunk (gzip, WASM excluded) | ≤ 120 KB | `check:dist` |
| CSS (gzip) | ≤ 30 KB | `check:dist` |
| `sw.js` (gzip) | ≤ 6 KB | `check:dist` |
| WASM sizes | Recorded in `scripts/engine-sizes.json`; fail on > 10 % growth without an update | `check:dist` |
| Reference sizes | Compiler (0.8.0-rc4) 30.2 MB raw / about 10.9 MB gzip; renderer (0.7.0) 0.97 MB raw / 0.36 MB gzip; default fonts (17 files) 9.7 MB raw / 6.4 MB gzip | measured 2026-12-05 |
| Editor ready (warm cache, CI Chromium) | ≤ 1,000 ms from navigation to a focused, typeable editor | `perf.spec.ts` |
| First preview (warm cache) | ≤ 4,000 ms to the rendered template | `perf.spec.ts` |
| Edit to preview (10-page fixture, after debounce) | p95 ≤ 500 ms | `perf.spec.ts` |
| Main thread during compile | no long task > 100 ms (Chromium `longtask` observer) | `perf.spec.ts` |
| Import of 500 small files | ≤ 3 s, UI responsive | `import.spec.ts` |

If a timing budget is flaky in CI, record the measured median in `DECISIONS.md` and set the budget to 1.5× that median. Never just delete the check.

**Speed rules:**
- Only the shell loads up front; Drive, zip, merge view, formatter, symbols and dialogs are lazy.
- The engine downloads in parallel with the first paint.
- Edits send one file to the worker, never the whole project.
- Only visible pages render, and unchanged pages aren't touched.
- Fonts load lazily.
- Drive requests use minimal `fields`.

---

## 14. Constants and messages (exact values; `src/core/constants.ts`, `src/core/messages.ts`)

| Constant | Value |
|---|---|
| `LIMITS.maxFileBytes` | 50 MiB |
| `LIMITS.maxEditableTextBytes` | 5 MiB |
| `LIMITS.maxProjectBytes` | 500 MiB |
| `LIMITS.maxFilesPerProject` | 5,000 |
| `LIMITS.maxPathChars` / `maxPathDepth` / `maxNameChars` | 240 / 32 / 120 |
| `LIMITS.zipMaxEntries` | 5,000 |
| `LIMITS.zipMaxTotalBytes` | 500 MiB (declared uncompressed) |
| `LIMITS.zipMaxRatio` | 200:1 for any entry over 1 MiB |
| `LIMITS.packageMaxBytes` / `packagesPerProject` / `packageBytesPerProject` | 30 MiB / 50 / 200 MiB |
| `LIMITS.shareMaxChars` / `shareMaxBytes` | 32,000 / 1 MiB |
| `TIMING.autosaveMs` / `compileDebounceMs` / `compileTimeoutMs` | 400 / 300 / 20,000 |
| `TIMING.autoCompilePauseAfterKills` | 3 |
| `HISTORY.minIntervalMs` / `maxPerFile` / `maxAgeDays` | 120,000 / 50 / 30 |
| `TRASH.maxAgeDays` | 30 |
| `SYNC.autoSyncDelayMs` / `focusResyncMs` / `resumableThresholdBytes` | 5,000 / 60,000 / 5 MiB |
| `SYNC.retry` | 6 attempts, 1 s → 32 s, full jitter |
| `SYNC.tokenMarginS` | 120 |
| `BACKUP.retention` | 20 per project |
| `TEXT_EXT` | `typ bib yml yaml csl json toml csv tsv txt md xml svg tex lua` (`svg` also renders as an image) |
| `IGNORED_NAMES` | `.git node_modules __MACOSX .DS_Store Thumbs.db desktop.ini`, plus the prefix `._` |

| Message key | Exact text |
|---|---|
| `engineLoading(l, t)` | `Loading Typst engine… {l} / {t} MB` |
| `compileTimeout` | `Compilation took longer than 20 s and was stopped.` |
| `autoCompilePaused` | `Auto-compile is paused after 3 stopped compilations. Press Compile to try again.` |
| `packageMissing(spec)` | `{spec} isn't downloaded yet. Connect to the internet once to fetch it.` |
| `savedLocally` | `Saved locally` |
| `offlineReady` / `offlinePreparing(p)` / `offlineNeedsPackages(n)` | `Offline ready` / `Preparing offline use… {p}%` / `Needs internet for {n} package(s)` |
| `storageFull` | `Storage is full. Free space in Settings → Storage, or export your projects.` |
| `storageBlocked` | `This browser is blocking storage. Your work isn't being saved — export it before closing.` |
| `safariEviction` | `Safari may delete this site's data after 7 days without a visit. Add Mudrak to your Dock or Home Screen, or turn on Drive backups.` |
| `otherTab` | `This project is open in another tab, so it's read-only here.` |
| `framed` | `Mudrak can't run inside another site. Open it directly.` |
| `linkBlocked` | `Blocked a link that isn't http, https or mailto.` |
| `updateReady` | `A new version is ready.` (button: `Reload`) |
| `popupClosed` | `Google sign-in was closed before it finished.` |
| `addOrigin(o)` | `Add {o} to Authorized JavaScript origins for this Client ID in Google Cloud.` |
| `clientIdChange` | `Projects created with the old Client ID won't be visible with the new one. Drive limits each app to its own files.` |
| `skipTooLarge(l)` / `skipHidden` / `skipUnsafePath` / `skipCaseDuplicate` / `skipLimit` | `Too large (limit {l})` / `Hidden or system file` / `Unsafe path` / `Same name as another file except for letter case` / `Project limit reached` |
| `encryptionWarning` | `If you forget this passphrase, the backup can't be opened.` |

Task cards add further keys, each with its exact text (for example `engineFailed`, `engineOffline`, `packageTooLarge`, `safeMode`, `formatFailed`, `backupCorrupt`).

---

## 15. Data model (`src/core/types.ts`)

```ts
type ProjectId = string;   // crypto.randomUUID()
type FileId = string;      // stable across renames and moves
type SyncStatus = 'not-connected' | 'synced' | 'syncing' | 'changes-not-synced'
  | 'offline' | 'conflict' | 'reconnect-needed' | 'error';

interface Project {
  id: ProjectId; name: string; mainFile: string;           // POSIX path, no leading slash
  storage: 'idb' | 'folder'; folderHandleKey?: string;
  createdAt: number; updatedAt: number; trashedAt?: number;
  origin: 'template' | 'import' | 'folder' | 'link' | 'drive' | 'new';
  sync: { enabled: boolean; driveFolderId?: string; lastSyncAt?: number };
  typstVersion: string;
}
interface FileEntry {
  id: FileId; projectId: ProjectId; path: string;
  kind: 'text' | 'binary'; size: number; sha256: string;   // localHash
  text?: string; blob?: Blob;                               // exactly one set ('idb' storage)
  updatedAt: number; trashedAt?: number;
}
interface FolderEntry { projectId: ProjectId; path: string }
interface SyncRecord {
  fileId: FileId; projectId: ProjectId; driveFileId?: string;
  lastSyncedHash?: string; remoteRevision?: string; remoteModifiedTime?: string;
  remotePath?: string; tombstone?: { deletedAt: number };
}
interface HistoryEntry {
  id: string; projectId: ProjectId; fileId: FileId; path: string; createdAt: number;
  reason: 'interval' | 'save' | 'before-restore' | 'before-sync-overwrite' | 'before-conflict';
  sha256: string; text?: string; blob?: Blob;
}
interface PackageEntry { spec: string; tarGz: Blob; size: number; imports: string[]; fetchedAt: number; lastUsedAt: number }  // spec: 'preview/cetz/0.4.2'
interface FontEntry { id: string; projectId: ProjectId | null; fileName: string; blob: Blob; size: number }
interface Diagnostic {
  path: string; package?: string; severity: 'error' | 'warning'; message: string;
  line: number; col: number; endLine: number; endCol: number;    // 1-based
}
interface PageSize { width: number; height: number }              // points
interface NewFile { path: string; text?: string; blob?: Blob; id?: FileId }   // a given id is kept
```

IndexedDB `mudrak`, version 1:

| Store | Key path | Indexes |
|---|---|---|
| `projects` | `id` | — |
| `files` | `id` | `byProject` on `projectId`; `byProjectPath` on `['projectId', 'path']` (not unique: a trashed file may share a path with a live one) |
| `folders` | `['projectId', 'path']` | `byProject` on `projectId` |
| `sync` | `fileId` | `byProject` on `projectId` |
| `history` | `id` | `byFile` on `fileId`; `byProject` on `projectId` |
| `packages` | `spec` | — |
| `fonts` | `id` | `byProject` on `projectId` |
| `handles` | `key` | — (values `{ key, handle }`) |
| `kv` | `key` | — (values `{ key, value }`) |

For a live-folder project, `files` holds metadata only (no `text` or `blob`); the content is on disk.

Migrations are versioned functions with tests.

---

## 16. Testing

**Unit (Vitest, node environment; `fake-indexeddb` for storage; mocked `fetch` for Drive and packages):**
- `decide()` truth table: every row of §11.4.
- Path rules: a table of hostile inputs (`../x`, `/etc`, `C:\x`, `a//b`, NUL, very long names, case duplicates, NFC/NFD pairs).
- Zip guard: a synthetic bomb, too many entries, a ratio breach.
- Package spec scanner and dependency recursion caps.
- Diagnostics range parser.
- History pruning; trash expiry.
- Drive client: query strings, `fields`, multipart bodies, the backoff schedule (fake timers), idempotent create.
- Backup manifest verification.
- CSP string snapshot.

**E2E (Playwright, projects as in gati-chitra):**
- Preview and PDF of every template.
- `sys.version` equals `ENGINE.typstVersion` (§6.1).
- Multi-file VFS.
- Import of files, folder, zip and drag-drop, plus a hostile-zip report.
- Package fetch (routed to a fixture tarball) and offline reuse.
- Offline after first visit (Chromium SW test, like gati-chitra's `offline.spec.ts`).
- Network allowlist: every request is same-origin unless the test routes a package or Google.
- CSP violation listener in a shared fixture.
- Multi-tab lock.
- Watchdog with a runaway document.
- Subpath deploy: `BASE_PATH=/Mudrak/`.
- Mobile tabs.
- axe states; keyboard flows; perf budgets.

**Fake Google:**
- Route `https://accounts.google.com/gsi/client` to a stub defining `google.accounts.oauth2.initTokenClient`.
- Route `https://www.googleapis.com/**` to `tests/support/fake-drive.ts`, an in-memory Drive implementing the calls in §11.3 with `appProperties` queries, `headRevisionId` and `sha256Checksum`.
- Tests: connect, push, pull, rename, delete, every conflict choice, token expiry mid-sync (fake returns 401), backup and restore with a corrupted hash.

**Manual check before v1.0** (in `RELEASE_CHECKLIST.md`): one real Google account on the deployed site. Connect, sync, conflict, backup and restore. Confirm the real `sha256Checksum` format.

### Review focus

These seven situations are most likely to hurt a user and aren't covered by any single feature test. Each needs its own named test:

1. **Token expires or the popup is closed mid-sync.** Nothing is lost. The status reads `Reconnect needed`. After reconnecting, the sync finishes with no duplicate Drive files.
2. **Two tabs on one project.** One edits and one is read-only. Only one tab syncs. "Edit here instead" moves the lock cleanly.
3. **Offline before the engine is cached, and offline after.**
   - Before: a clear message, the editor still works and compile waits.
   - After "Offline ready": a reload offline still compiles and exports PDF.
   - A missing package gives `MSG.packageMissing`, not a cryptic error.
4. **Hostile import:** a zip bomb, `../` paths, 10,000 tiny files, a 2 GB file, an SVG with script, a `.typ` with a `javascript:` link, an HTML file. All are rejected or neutralized without freezing the UI, and the report lists the reasons.
5. **Runaway Typst code.** The watchdog restarts the worker within 20 s and keeps the last good pages. After 3 kills, auto-compile pauses.
6. **Storage pressure.** Quota exceeded during import or save leaves no partial project and shows `MSG.storageFull`. On Safari without persistence, `MSG.safariEviction` appears.
7. **Deploy while a user is editing.** The new SW waits for the Reload click. The engine cache is reused, with no 11 MB download, when the engine is unchanged.

---

## 17. Milestones and acceptance gates

Each milestone ends with every gate checked by a command or a test, `handoff.md` updated, and a version tag. The task cards for each milestone are in `docs/superpowers/plans/2026-12-05-mudrak-0<n>-*.md`.

**M1 — v0.1 Foundation and engine**
- Repo bootstrapped with gati-chitra's conventions (`.nvmrc`, `.npmrc`, configs, repo tests, checks, deploy workflow); chrome, tokens and three-card shell with splitters; phone tabs.
- Engine worker (0.8.0-rc4) with module posting, self-hosted lazy fonts, VFS, virtualized SVG preview, diagnostics list, PDF export.
- Single local project in IndexedDB; Academic Paper template.
- CSP plugin, base-path handling, shell-only SW, deploy workflow, `check:dist`.
- **Gates:**
  - templates compile in Chromium, Firefox and WebKit;
  - PDF downloads;
  - `sys.version` test passes;
  - no CSP violations;
  - subpath e2e passes;
  - budgets pass;
  - the D3 engine decision and the §6.7 render-method measurement are recorded in `DECISIONS.md`.

**M2 — v0.2 Projects, files and local import**
- Multi-project and file tree CRUD; Trash; all import methods in §7.2 except the live folder; import report.
- All templates; zip and file export; local history; multi-tab lock; persistence request; Storage dialog.
- **Gates:**
  - hostile-import tests (Review focus 4);
  - atomic import on quota failure;
  - multi-file template exercises `#import`, `#include`, `#image()` and `#bibliography()`;
  - axe clean.

**M3 — v0.3 Offline and packages**
- Three-cache SW, warm-offline, offline indicators, update flow.
- Package registry and IndexedDB cache with recursion and prefetch on import; project fonts; Safari notice; safe mode; watchdog.
- **Gates:**
  - an offline reload after warm-up compiles a project that uses a cached package;
  - an engine-unchanged deploy reuses the engine cache;
  - Review focus 3, 5, 6 and 7.

**M4 — v0.4 Editor power and local folders**
- Autocomplete, snippets, symbol picker, outline, command palette, quick open, find in project.
- Formatter, spellcheck toggle, PNG/SVG export, Present mode, share links, live local folder (Chromium), file handlers.
- **Gates:**
  - each feature has an e2e test;
  - budgets still pass (lazy chunks);
  - live folder round-trips edits to disk in Chromium and is hidden elsewhere.

**M5 — v0.5 Google Drive**
- Settings with Client ID override; lazy GIS connect and disconnect; Drive client; sync engine with every §11.4 rule; status pill; conflict dialog with diff.
- Auto-sync; backups (create, list, restore, retention); new-device download.
- **Gates:**
  - fake-Drive e2e covers every decision row and Review focus 1 and 2;
  - no Google request happens before the Connect click (network test);
  - the manual real-account check passes.

**M6 — v1.0 Hardening and docs**
- README, SECURITY.md, PRIVACY.md, `privacy.html`, `about.html`, third-party notices (fonts OFL/GUST/Bitstream Vera, typst.ts Apache-2.0, every bundled library).
- Release checklist; a full cross-browser run; a performance pass.
- Landing repo `ucorz/ucorz.github.io`, Search Console verification, and branding submitted to Google (§18).
- **Gates:** the whole `RELEASE_CHECKLIST.md`, with `npm audit` clean at high severity; the landing page has no scripts and no CSP violations.

---

## 18. Deliverables

- **Repository files:**
  - source per §5;
  - `.github/workflows/deploy.yml`: lint, unit, build, `check:dist`, e2e, then deploy `dist/` with `actions/upload-pages-artifact` and `actions/deploy-pages`. It computes `BASE_PATH` from the repository name (`/Mudrak/`) and passes `VITE_GOOGLE_CLIENT_ID` from `vars.VITE_GOOGLE_CLIENT_ID`;
  - `.github/dependabot.yml`;
  - `.env` with public defaults only (`VITE_SITE_URL=https://ucorz.github.io/Mudrak/`, `VITE_SOURCE_URL=https://github.com/ucorz/Mudrak`, and an empty `VITE_GOOGLE_CLIENT_ID=`), and `.env.example`;
  - `.npmrc`; `.nvmrc`;
  - the agent files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`), the plan under `docs/superpowers/plans/`, `docs/notes/typst-ts-api.md`; `DECISIONS.md`; `handoff.md`;
  - `SECURITY.md`; `PRIVACY.md`; `LICENSE`;
  - `RELEASE_CHECKLIST.md`.
- **Landing repo `ucorz/ucorz.github.io`** (separate and small; built in M6):
  - Built in Mudrak's repository under `docs/landing/` (M6-T06); the owner copies it into the landing repo.
  - `index.html`: the ucorz logo and a short list of ucorz apps (Mudrak first). Each entry has one line of description, an Open link and its privacy link.
  - Script-free, with the CSP `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'`. Dark mode comes from `prefers-color-scheme` alone.
  - The Google Search Console verification file (`google<token>.html`) at the root.
  - It never registers a service worker and never uses browser storage.
  - Published from the `main` branch root, with a `.nojekyll` file.
- **README.md** (humanized; the owner's first two lines stay, O-4):
  - What the app does and the data table (§12.4).
  - Local development: `npm install`, `npm run dev`, `npm test`, `npm run build`, `npm run preview`.
  - **Google Cloud setup, step by step.** Check the console labels against the live console while writing; newer consoles group these under "Google Auth Platform":
    1. Create a project.
    2. Enable the **Google Drive API** (and the **Google Picker API** only if the Picker is turned on).
    3. Branding: app name **Mudrak**, the ucorz logo (square 120×120 PNG), support email, home page `https://ucorz.github.io/Mudrak/about.html`, privacy policy `https://ucorz.github.io/Mudrak/privacy.html`, authorized domain `ucorz.github.io`. Never use Google product names or logos.
    4. Audience: **External**. Use Testing (add test users) while trying it out; **In production** lets anyone use it. `drive.file` is non-sensitive, so full app verification isn't needed.
       - To show "Mudrak" and the ucorz logo, complete brand verification. Without it, the consent screen shows only the domain.
       - First verify `https://ucorz.github.io/` in Google Search Console with the HTML-file method; the file lives in the landing repo.
       - Then use **Verify branding** and **Publish branding**. A manual review usually takes 2–3 business days.
       - Use the same Google account for Search Console and every ucorz Cloud project, so one verification serves them all.
    5. Data access: add `.../auth/drive.file`.
    6. Clients → Create → **Web application** → Authorized JavaScript origins: `http://localhost:5173`, `http://localhost:4173` (preview and e2e), and `https://ucorz.github.io` (no path, no trailing slash). No redirect URIs are needed for the token model.
    7. Copy the Client ID. It's public by design. Never create or commit a client secret.
  - **GitHub Pages deployment** (repo `ucorz/Mudrak`):
    - Repo Settings → Pages → Source: **GitHub Actions**.
    - If the organisation restricts Actions, allow them in **ucorz** → Settings → Actions → General.
    - Settings → Secrets and variables → Actions → **Variables** → `VITE_GOOGLE_CLIENT_ID`, at repo or organisation level.
    - Push to `main`. The site appears at `https://ucorz.github.io/Mudrak/` (the path is case-sensitive).
    - For a fork: deploy, then paste your own Client ID in Settings, or set the variable.

---

## 19. Owner decisions, builder's choices, and things to verify

### 19.1 Decided by the owner

- **O-1 Origin:** Mudrak deploys from the `ucorz` organisation: repo `ucorz/Mudrak`, site `https://ucorz.github.io/Mudrak/` (case-sensitive path), OAuth origin `https://ucorz.github.io`.
  - `ucorz.github.io` is the shared origin for future ucorz apps (document, spreadsheet and LaTeX editors) under the suite rules (§3.1).
  - The root repo `ucorz/ucorz.github.io` is the landing page and holds the Search Console file for brand verification.
  - Separately: gati-chitra's SECURITY.md says it has a CSP, but its live page and source set none.
- **O-2 Name:** Mudrak.
- **O-3 Consent screen:** Mudrak's name with the ucorz logo, through brand verification (§18).
- **O-4 README:** the owner wrote the first README (`# Mudrak` and `An online Typst editor that's easy to use. No installation`). Agents leave it alone until M6-T03, which keeps those two lines.

### 19.2 Left to the builder (record each in `DECISIONS.md`)

- Exact file split within §5.
- How templates are stored (follow gati-chitra's `public/templates/index.json` pattern).
- Icon drawings.
- Autocomplete ranking.
- `renderSvg` window vs. split (measured in M1).
- Toast placement.
- The empty-state copy not listed in §14.
- Whether history diffs use unified or side-by-side view.

### 19.3 Verify in `node_modules` before coding (and record)

The engine facts are pre-filled in `docs/notes/typst-ts-api.md`, each marked unchecked. M1-T05 checks every line against the installed packages and marks it, before any engine code is written. Other libraries are checked by the task that adds them:
- typst.ts (M1-T05): `init` / `getModule` / `loadFonts` lazy-font behaviour in a worker; `PackageResolveContext.untar` accepts `.tar.gz` bytes; the `diagnostics: 'full'` range format (M1-T07 captures samples); `evictCache` in 0.8.x; `RenderSvgOptions.data_selection` and `window`; the glue's `new Function` imports never run on the page (the CSP e2e test stays green).
- codemirror-lang-typst's `typst_lezer()` entry (M1-T09).
- fflate's `unzip` filter gives declared sizes before inflating (M2-T04).
- The typstyle glue exports `__wbg_set_wasm` and `format` (M4-T05).
- GIS `initTokenClient` options and `revoke` (M5-T04).

---

## Appendix A. What changed from v1

1. GitHub-Pages-only limits made explicit: gzip-only, 10-minute caching, size and bandwidth limits, no headers, shared origins. Mudrak moves to `ucorz.github.io`, shared only with future ucorz apps under the suite rules (O-1, §3.1).
2. The UI now follows gati-chitra's tokens, layout and components. The stack moved from React + Tailwind to gati-chitra's vanilla TypeScript, so its chrome, service worker, checks and tests are reused. Diagnostics moved under the editor, as in gati-chitra. jszip was replaced by fflate inside a worker.
3. Engine pinned with evidence: typst.ts 0.8.0-rc4 (Typst 0.15.1) gated, with 0.7.0 (Typst 0.14.2) as fallback. All assets self-hosted; jsDelivr defaults disabled.
4. Added a local import pipeline (files, folders, zip, drag-drop, paste, live folder, file handlers) with limits, path rules and an import report.
5. Added offline-first details: split service-worker caches, warm-offline, per-project offline badge, persistence, the Safari 7-day cap, multi-tab locks.
6. Added Typst Universe packages with an offline cache. v1 had no package support.
7. Security model: exact CSP, preview script removal (`js: false`), link guard, no `blob:` navigation, zip-bomb and path rules, lazy GIS, frame-busting, supply-chain rules.
8. Drive sync made robust: `appProperties` ids, `headRevisionId`/`sha256Checksum`, a full three-way decision table, rename handling, idempotent creates, the `drive.file` visibility limit, the Client-ID-change warning, and a two-click connect that survives popup blockers. The "Unsaved Local Changes" status is now "Changes not synced", because edits are always saved locally.
9. Performance budgets and speed rules: lazy fonts, module reuse on restart, virtualized pages, watchdog.
10. New features: packages, local history, trash, outline, command palette, symbol picker, formatter, share links, Present mode, backup reminders, safe mode.
11. Phases replaced by six milestones with testable gates, a fake Google for e2e, and a Review focus list.
12. v2.1 and v2.2: named Mudrak and deployed from the `ucorz` organisation. Storage, cache and lock names use the slug `mudrak`. Added ucorz suite rules for future apps, plus a landing repo and brand verification so the consent screen shows Mudrak with the ucorz logo.
13. v3.0: the repository is `ucorz/Mudrak`, so the site is `https://ucorz.github.io/Mudrak/` (GitHub Pages paths are case-sensitive). The design now ships with an agent kit for coding agents of mixed strength: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, pre-filled engine notes, and a plan index with six milestone files of small task cards (tiers, exact interfaces, tests first, exact commit messages). Decisions made while planning: PNG export rasterises the worker's SVG; typstyle is instantiated without a Vite plugin; font packs are named (Noto SC and Noto Color Emoji); symbols come from codex 0.3.0; IndexedDB key paths are fixed; main-file detection gained rules 5 and 6; `openProject` carries `fontKey`; `PackageEntry` stores `imports`; `NewFile` can carry an `id`.
