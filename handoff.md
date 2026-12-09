# Handoff

The newest entry goes at the top. See AGENTS.md §10 for the format.

## 2026-12-09 M3-R — Claude Code / Opus 5.5 (final whole-branch review by Opus; fixes by an Opus subagent)
- Done: the M3 whole-branch review found one Important issue (one unreadable stored project file stopped the app from starting, in every reload) and minors; fixed: unreadable files open empty and are reported once (`MSG.fileUnreadable`, new: please check its wording), the watchdog's restart and re-open are bounded (`TIMING.engineRestartMs` 30 s) and the stop message shows at once, package downloads time out when stalled (`TIMING.packageStallMs` 30 s), a PDF export cut off by a restart shows `MSG.compileTimeout`, the offline badge and import report now agree with the status bar (they need the service-worker caches too), going online retries a failed restart, and a failed status read no longer turns a good import into an error. **Not committed.** Patch `29-M3-R.patch`, message `fix: address review of M3 [M3-R]`. **Then tag `v0.3.0` on that commit.**
- Left for the owner: `unpackedBytes` in M3-T04's interface is computed but unused (removing it changes a card's Interfaces); the `failed` set and the `packageMissing` wording after a transient online failure (plan-mandated); the renderer `.wasm` request on each restart (needs a spec §5 change); a cross-family review of M3 (index prompt 2.5.1), owed with M1-T07, M1-T08, M1, M3-T01 and M2. Parked minors are listed in DECISIONS (`M3-R`) and in the final review file.
- Checks: npm test (550 passed), lint ok, build ok, check:dist ok (initial JS 145.7 of 150 KB, 4.3 KB left: keep M4's page code lazy); fixer: `BASE_PATH=/Mudrak/` e2e 418 passed, 12 skipped, 0 failed.
- Open / next: apply patches 20–29 on `m3-offline-packages` (from `main` after M2 is merged), commit each with its message, tag `v0.3.0`, do the manual checks in the M3-T10 entry. The next preflight runs `npm ci` once (the lockfile version changed). Then M4.

## 2026-12-09 M3-T10 — Claude Code / Opus 5.5 (implemented by an Opus subagent, reviewed)
- Done: the M3 release task. Added `offline reload compiles a project with a cached package`; an e2e that clicks the update toast's Reload in all three desktop browsers; fixed WebKit hit-testing the preview's text layer over the dock (`.dock { position: relative; z-index: 1 }`, the old M1 "can't click the dock's Reload" bug, which also blocked Undo, Compile and Export); fixed the project switcher button having no name during boot (the `layout.spec.ts` axe flake); added a storage-full e2e for Review focus 6. Version `0.3.0`. **Not committed.** Patch `28-M3-T10.patch`, message `release: v0.3.0 offline and packages [M3-T10]`. The whole-branch review of M3 follows; tag `v0.3.0` after its fix commit (M3-R), as with v0.2.0.
- Review focus → passing tests:
  1. Offline reload with a cached package: `offline.spec.ts` › `offline reload compiles a project with a cached package` (chromium).
  2. App-only deploy keeps the engine and font caches: unit `cache-lists.test.ts` › `only the shell id changes when only app code changes`; `sw-logic.test.ts` › `keeps the engine and font caches when only the app changes`; e2e `engine-cache.spec.ts` (3 browsers).
  3. Offline before the engine is cached: `pwa.spec.ts` › `offline before the engine is cached` (chromium).
  4. Runaway Typst code: `watchdog.spec.ts` › `runaway document trips the watchdog` and `pages rendered before a stop survive scrolling away and back` (3 browsers).
  5. Hostile package: unit `packages.test.ts` › `rejects a package with an unsafe path`.
  - Spec §16 focus 6 (storage pressure): `storage.spec.ts` › `a full disk while saving shows the storage-full message` (3 browsers), `notices.spec.ts` › `safari notice shows once a week` (webkit), plus unit tests. Focus 7 (deploy while editing): `pwa.spec.ts` › `the update toast takes the Reload click` (3 browsers), `update-toast.test.ts`, `sw-register.test.ts`.
- Checks: `BASE_PATH=/Mudrak/ npm run test:e2e`: 415 passed, 12 skipped (by design), 0 failed, no retries (chromium 140, firefox 135, webkit 136, mobile-chrome 2, mobile-safari 2); npm test 533, lint, build, check:dist ok (initial JS 145.1 of 150 KB).
- **Owner's manual checks:** (1) on the deployed site, load once, wait for "Offline ready", turn Wi-Fi off, reload, and compile a document that uses a package you imported before; (2) deploy a small text change and confirm no `.wasm` is downloaded again (DevTools → Network); (3) merge, push and check the deploy; (4) in Safari with a long document, click a dock button (for example Undo after deleting a file) to confirm the dock fix.
- Owed: a cross-family review of M3 (index prompt 2.5.1); the card's box stays unticked.

## 2026-12-09 M3-T09 — Claude Code / Opus 5.5 (implemented by a Sonnet subagent, reviewed)
- Done: Safari users whose storage isn't persisted see a storage-eviction notice at most once a week ("Got it" records `safariNoticeAt`); a project changed this week with no safe copy in the last week shows a backup reminder in the dock with an Export button; the project zip export and the all-projects export record the safe copy (`kv` key `safeCopy:<id>`; M5's backups and syncs will call `markSafeCopy` too). **Not committed.** Patch `27-M3-T09.patch`, message `feat(app): Safari storage notice and backup reminder [M3-T09]`.
- Review: one fix round (the "stays hidden" e2e checks now wait for the notices decision, proved by two mutation runs).
- Checks: npm test (533 passed), lint ok, build ok, check:dist ok (initial JS 145.0 of 150 KB); implementer: e2e all five 402 passed, 10 skipped; controller: notices e2e in three browsers 4 passed, 2 skipped (Safari test outside WebKit).
- Open / next: M3-T10 (release).

## 2026-12-09 M3-T08 — Claude Code / Opus 5.5 (implemented and reviewed by Opus subagents)
- Done: a compile that runs past 20 s is stopped, the engine worker restarts (reusing the compiled compiler module: one `.wasm` download across restarts) and the project re-opens with its packages and fonts; the last good pages stay, even when scrolled; after three stops in a row auto-compile pauses until Compile or Mod+Enter; the worker evicts its cache every 20 good compiles; two failed starts in a row open safe mode (no auto-compile; `SafeMode.on` for M5's sync) with a "Leave safe mode" banner. M3-T02's `RestartableEngine` wrapper was removed: the client's own `restart()` now serves the offline first start too. **Not committed.** Patch `26-M3-T08.patch`, message `feat(engine): compile watchdog, auto-compile pause and safe mode [M3-T08]`.
- **For the owner:** each restart requests the renderer `.wasm` again (0.49 MB gzip, usually from cache). Spec §6.1 item 3 names only the compiler module; avoiding this would change the worker protocol (spec §5).
- Review: one fix round (the last good pages no longer blank when the preview scrolls after a stop).
- Checks: npm test (519 passed), lint ok, build ok, check:dist ok (initial JS 144.4 of 150 KB); implementer: e2e all five 397 passed, 8 skipped, 1 flaky (`layout.spec.ts` axe on the empty shell: the project switcher button has no name for about 10 ms; also on the pre-task build); controller: watchdog, offline and PWA e2e in three browsers 18 passed.
- Open / next: M3-T09 (notices), then M3-T10 (release).

## 2026-12-09 M3-T07 — Claude Code / Opus 5.5 (implemented and reviewed by Opus subagents)
- Done: font files in a project (`.ttf`, `.otf`, `.ttc`) are used by the engine; optional font packs (Chinese Simplified: Noto Sans SC and Noto Serif SC; colour emoji: Noto Color Emoji) download only when asked, from the Fonts dialog (`dialog-fonts`, opened from Settings), are stored in IndexedDB, and stay offline. The worker rebuilds its compiler when the font set changes, on the same path as M3-T05's package rebuild; that path now frees the old compiler and keeps a miss until the rebuild succeeds. **Not committed.** Patch `25-M3-T07.patch` (large: it carries the three pack files, about 30 MB, in `public/font-packs/`), message `feat(fonts): project fonts and optional font packs [M3-T07]`.
- Review: one fix round (an unreadable stored pack no longer stops every project from starting; it is left out).
- Checks: npm test (476 passed), lint ok, build ok, check:dist ok (initial JS 143.4 of 150 KB); implementer: e2e all five 386 passed; controller: fonts and dialog axe e2e in chromium, firefox, webkit 36 passed.
- Open / next: M3-T08 (watchdog and safe mode).

## 2026-12-09 M3-T06 — Claude Code / Opus 5.5 (implemented by a Sonnet subagent, reviewed)
- Done: after an import (online, auto-download on) the project's packages are prefetched; the import report gets a Packages section and an offline verdict (`MSG.offlineReady` / `MSG.offlineNeedsPackages(n)`); the project switcher shows a per-project badge; the project menu gets "Make available offline"; a Settings dialog (`dialog-settings`, loaded lazily) has Packages (the auto-download switch) and Storage sections. **Not committed.** Patch `24-M3-T06.patch`, message `feat(packages): prefetch on import and offline-ready badge [M3-T06]`.
- Review: approved; one fix round for a Firefox page crash under axe, caused by `aria-labelledby` on the settings `<section>`s (removed; sections keep their `<h3>`). Don't re-add it.
- Checks: npm test (450 passed), lint ok, build ok, check:dist ok (initial JS 142.4 of 150 KB); implementer: e2e all five 371 passed, 8 skipped; controller: Firefox dialogs-axe repeated 20 times, 140 passed.
- Open / next: M3-T07 (fonts and font packs).

## 2026-12-09 M3-T05 — Claude Code / Opus 5.5 (implemented and reviewed by Opus subagents)
- Done: the engine worker's cached package registry and the page's fetch-and-recompile loop: `#import "@preview/…"` fetches the package once through `fetchPackage`, stores it in IndexedDB, sends it to the worker, recompiles, and reuses it after a reload (offline too); a missing package offline gives a clear diagnostic. The worker extracts packages itself with `readTar` (the parser that validated them) and never calls `ctx.untar`, whose paths can differ. **Not committed.** Patch `23-M3-T05.patch`, message `feat(engine): cached package registry with fetch-and-recompile loop [M3-T05]`.
- **For the owner (AGENTS.md §6.2):** the typst.ts compiler remembers a package miss for its whole life, so a recompile after the package arrives never sees it. The worker now starts a fresh compiler (about 15 ms; the WASM module is reused) when a missed package arrives and re-adds the project files. A real source change followed by `evictCache(0)` would also clear the miss, but that relies on undocumented engine internals; a new compiler has no memory by construction. The reviewers confirmed the behaviour with the real WASM and judged the workaround safe as built; the engine notes (docs/notes/typst-ts-api.md) record the facts. You may still prefer another approach.
- Review: one fix round (a broken package cache no longer stops startup; the library facts in the notes and DECISIONS corrected). The tier-3 cross-family review is still owed (the card's last box is open).
- Checks: npm test (445 passed), lint ok, build ok, check:dist ok (initial JS 141.4 of 150 KB, worker 30.9 KB); implementer: e2e all five 356 passed, 8 skipped.
- Open / next: M3-T06 (prefetch, offline badge, settings). Initial JS is near its budget: new page code that isn't needed at startup should load lazily.

## 2026-12-08 M3-T04 — Claude Code / Opus 5.5 (implemented by a Sonnet subagent, reviewed by Opus ones)
- Done: the tar reader (`src/core/tar.ts`), the package dependency closure, the IndexedDB package cache (Blob-safe in WebKit private windows, through `blobs.ts`), `fetchPackage` (content-length checked first, streamed bytes counted, unsafe packages never returned), `scanPackage` in the zip worker (gzip capped at 200 MiB), four messages and a deterministic fixture package. **Not committed.** Patch `22-M3-T04.patch`, message `feat(packages): package cache and fetcher [M3-T04]`.
- Review: three fix rounds. Round 1: every tar entry is judged whatever its type, every path record is judged, a non-octal size throws instead of looping forever, and `fetch` is called unbound (bound to `deps` it throws "Illegal invocation" in browsers). Round 2: paths over 100 bytes read again. Round 3: the header name is always judged, because the engine's `untar` uses the raw header name and ignores long-name and pax records (the reviewer loaded the real WASM to show it). Final re-review: brute force over 57,804 accepted archives found none that lets the engine write outside the package folder.
- **For M3-T05:** a safe package with a path over 100 bytes reaches the engine truncated, since `untar` uses header names. M3-T05 must insert the files itself from `readTar`'s full paths, or refuse such packages with a clear message; and update the `untar` row in docs/notes/typst-ts-api.md.
- Checks: npm test (417 passed), lint ok, build ok.
- Decisions: the M3-T04 lines in DECISIONS.md.
- Open / next: M3-T05 (package registry, tier 3).

## 2026-12-08 M3-T03 — Claude Code / Opus 5.5 (implemented by a Haiku subagent, reviewed by a Sonnet one)
- Done: `src/core/packages-scan.ts`: `scanPackageSpecs`, `parseSpec`, `specKey`, `specFromKey`, `specString`, `packageUrl`, with the card's tests. Only the `@preview` namespace is accepted (spec §6.4). **Not committed.** Patch `21-M3-T03.patch`, message `feat(core): package import scanner [M3-T03]`.
- Checks: npm test (367 passed), lint ok, build ok (implementer); unit tests, lint and type check re-run by the controller.
- Review: Approved; minor test gaps deferred to the M3 final review (SDD ledger).
- Open / next: M3-T04 (package cache and fetcher).

## 2026-12-08 M3-T02 — Claude Code / Opus 5.5 (implemented by a Sonnet subagent, reviewed by another)
- Done: the install prompt (`#btn-install`, ported from gati-chitra), the web app manifest and icons, the offline indicator, the "engine isn't downloaded yet" state that waits for the network and then restarts the engine client (`src/engine/restartable.ts`, `src/app/engine-offline.ts`), and the update toast that reloads only when no compile or import is busy. PDF export and the shortcut listener moved out of `main.ts` (291 lines). **Not committed.** Patch `20-M3-T02.patch`, message `feat(app): install prompt, update prompt and offline indicator [M3-T02]`.
- Checks (implementer's report): npm test (359 passed), lint ok, build ok, check:dist ok, e2e all five: 344 passed (the new offline test failed once under load, then passed 8 of 8 and in two more full runs).
- Review: Approved, seven minor findings deferred to the M3 final review (SDD ledger `.superpowers/sdd/2026-12-05-mudrak-03-m3-offline-packages/progress.md`). The WebKit Reload click (M1 known issue) may be fixed by the fixed-position toast but is untested; M3-T10 should add that test.
- Decisions: the M3-T02 lines in DECISIONS.md.
- Open / next: M3-T03 (package scanner).

## 2026-12-08 M2-R (review of M2) — Claude Code / Opus 5.5
- Done: a fresh-context Claude review of M2 (same family; the cross-family review is still owed). Six important findings and ten minor ones were confirmed against the code and fixed, each with a test that failed first: Replace over the open file, zip stack overflow at 2,500 entries and hidden zip entries, a lock stolen during boot, the switcher showing another tab's project, huge zips read whole, resyncs and imports before the last save, plus path roots, pasted image names, editor drops, empty projects, reopened tabs, read-only Empty trash, conflict-dialog focus, current-file export, and dialog accessibility. Six minor ones are deferred with reasons (DECISIONS.md). **Not committed:** patch `19-M2-R.patch`, message `fix: address review of M2 [M2-R]`.
- Files: src/import/{zip-core.ts,collect.ts,plan.ts} and tests, src/storage/{locks.ts,locks.test.ts}, src/app/{session.ts,session.test.ts,import-ui.ts,import-ui.test.ts,project-ui.ts,read-only.ts,storage-banners.ts,main.ts,style.css,editor/editor.ts,editor/tabs.ts,explorer/explorer.ts,explorer/project-switcher.ts,dialogs/history.ts,dialogs/trash.ts,dialogs/storage.ts,dialogs/name-conflict.ts}, tests/e2e/{import,tabs,tabs-lock,export-project,history,dialogs-axe}.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (340 passed), lint ok, build ok, check:dist ok; the changed specs in chromium, firefox and webkit: 126 passed; e2e all five under BASE_PATH=/Mudrak/: 340 passed, 6 skipped, 0 failed.
- Decisions: four M2-R lines in DECISIONS.md.
- Open / next: commit patches 18 and 19, then tag `v0.2.0` on the M2-R commit. A cross-family review of M2 (index §2.5.1) is still owed.

## 2026-12-08 M2-T15 (release v0.2.0) — Claude Code / Opus 5.5
- Done: M2 release checks: the whole suite under `BASE_PATH=/Mudrak/`, axe on every M2 dialog (`dialogs-axe.spec.ts`; the History diff's two views now have names), a 10,000-file planning test, version 0.2.0. The fresh-context Claude review's fixes are patch 19 (M2-R entry above); tag after that commit. **Not committed:** patch `18-M2-T15.patch`, message `release: v0.2.0 projects, files and local import [M2-T15]`; then the owner tags it: `git tag v0.2.0`.
- Files: tests/e2e/dialogs-axe.spec.ts, src/import/plan.test.ts, src/app/dialogs/history.ts, package.json, package-lock.json (version); plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (333 passed), lint ok; e2e all five under BASE_PATH=/Mudrak/: 295 passed, 6 skipped; dialogs-axe and history specs in chromium, firefox and webkit: 24 passed. After the last change: build ok, check:dist ok, e2e all five: 310 passed, 6 skipped, 0 failed.
- Review focus, each with its passing test:
  1. Hostile import: `import.spec.ts` › `hostile import is safe` and `a dropped zip bomb is refused with its reason`; `plan.test.ts` › `skips the huge entry as too-large without reading it` (the card's `never reads oversize files`), `takes 10,000 tiny files up to the file limit and reads none of the rest`, `skips each traversal entry with unsafe-path`, `keeps the first of a case duplicate and skips the second`; `zip-core.test.ts` › `rejects a bomb before inflating it, and returns no file bytes`; `import.spec.ts` › `imports 500 small files within 3 s` (the page stays responsive).
  2. Quota exceeded mid-import: `run.test.ts` › `import is atomic on quota error`.
  3. Case-only rename: `idb-store.test.ts` › `renames by case only`.
  4. Two tabs, one project: `tabs-lock.spec.ts` › `second tab is read-only`.
  5. Deleting the main file: `file-actions.spec.ts` › `deleting the main file asks for a new one`.
- M2 gates (spec §17): hostile-import tests (above); atomic import on quota failure (above); the Thesis template uses `#import`, `#include`, `#image()` and `#bibliography()` and compiles with no diagnostics (`templates.spec.ts` › `every template compiles` › `thesis`); axe clean (`dialogs-axe.spec.ts`, `layout.spec.ts`, `explorer.spec.ts` › `the Explorer passes axe`).
- Decisions: the M2-T15 lines in DECISIONS.md.
- Owner's manual checks: import a real Typst project folder from the Mac in Safari and in Chrome; import a zip downloaded from typst.app; merge into `main`, push with tags, and check the deploy. Still owed: a cross-review by a model of another family (index §2.5.1) of M2, and of M1-T07, M1-T08, the M1 milestone and M3-T01.

## 2026-12-08 M2-T08 unblocked (WebKit Blobs, owner chose option 1) — Claude Code / Opus 5.5
- Done: where the browser won't store a Blob in IndexedDB (WebKit in a private window), binary files are stored as their bytes and handed back as Blobs; the store asks the browser once per page, on its first binary write. The six WebKit failures are gone, and M2-T08's and M2-T09's last checkboxes are ticked. **Not committed.** Patch `17-M2-T08-blobs.patch`, message `fix(storage): store bytes where WebKit refuses Blobs [M2-T08]` (or fold it into the M2-T08 commit).
- Files: src/storage/{blobs.ts,blobs.test.ts,db.ts,idb-store.ts}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (332 passed), lint ok, build ok, check:dist ok, e2e all five: 295 passed, 6 skipped, 0 failed.
- Decisions: three M2-T08 lines in DECISIONS.md (one is for M3 and M5: store packages, fonts and binary history through `atRest`/`fromStored`).
- Open / next: M2-T15 (M2 release): it needs the cross-family review of M2 (index §2.5; M2-T05's review box is folded into it). Spec §15 isn't edited; the owner may add a note that a binary file's bytes can be kept as an `ArrayBuffer` at rest.

## 2026-12-08 M2-T13 — Claude Code / Opus 5.5
- Done: local history (a version on Mod+S, before a restore, and at most every 2 minutes while editing; 50 per file, 30 days), the History dialog with a lazy read-only `@codemirror/merge` diff and Restore, the Trash dialog (files and projects, Restore and Delete forever) from the switcher's "Trash…", and the startup clean-up. Adds `@codemirror/merge@6.13.0` (index §3). **Not committed.** Patch `16-M2-T13.patch`, message `feat(history): local history with diff and trash dialog [M2-T13]`. That patch also carries this session's condensing of the M1 handoff entries.
- Files: src/storage/{history.ts,history.test.ts,trash.ts}, src/app/{history-ui.ts,dialogs/history.ts,dialogs/trash.ts,project-loader.ts,project-ui.ts,main.ts,editor/editor.ts,editor/editor.css}, tests/e2e/history.spec.ts, package.json, package-lock.json; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (327 passed), lint ok, build ok, check:dist ok (merge view only in a lazy chunk); history spec in chromium, firefox and webkit: 9 passed; e2e all five: 289 passed, 6 skipped, 6 failed (only the known WebKit Blob tests).
- Decisions: five M2-T13 lines in DECISIONS.md.
- Open / next: M2-T15 (M2 release), after the cross-family review of M2 (index §2.5). `main.ts` is at 295 lines.

## 2026-12-08 M2-T14 — Claude Code / Opus 5.5
- Done: the persistence request (once per page, after the user's own work exists: a new or imported project, or the first saved edit), the Storage dialog (origin usage, Mudrak's share, persistent or not, Empty trash, Export all projects) from the switcher's "Storage…", and the in-memory fallback with `banner-storage` when IndexedDB is blocked. `fake-indexeddb` moved to `dependencies` (same version, lazy chunk). Before that, the Explorer wiring moved out of `main.ts` into `project-ui.ts`. **Not committed.** Patch `15-M2-T14.patch`, message `feat(storage): persistent storage request and storage dialog [M2-T14]`.
- Files: src/storage/{usage.ts,usage.test.ts,db.ts}, src/app/{dialogs/storage.ts,storage-banners.ts,project-ui.ts,main.ts,dialogs/templates.ts,editor/viewers.ts}, tests/e2e/storage.spec.ts, package.json, package-lock.json; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (324 passed), lint ok, build ok, check:dist ok (largest lazy chunk 40.1 KB); storage spec in chromium, firefox and webkit: 9 passed; e2e all five: 280 passed, 6 skipped, 6 failed (only the known WebKit Blob tests).
- Decisions: six M2-T14 lines in DECISIONS.md. This settles M2-T08's persistence note.
- Open / next: M2-T13 (history and trash; adds `@codemirror/merge@6.13.0`), then M2-T15 (release), which needs the WebKit Blob decision first.

## 2026-12-08 M2-T12 — Claude Code / Opus 5.5
- Done: one editing tab per project with Web Locks: a second tab opens read-only with `banner-other-tab` and "Edit here instead" (steals the lock at boot; the old tab saves, tells the new one, and reloads read-only), and a `BroadcastChannel('mudrak')` that refreshes other tabs' project switchers. **Not committed.** Patch `14-M2-T12.patch`, message `feat(storage): one editing tab per project with web locks [M2-T12]`.
- Files: src/storage/{locks.ts,locks.test.ts}, src/app/{read-only.ts,main.ts,shell.css,editor/editor.ts}, tests/e2e/tabs-lock.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (320 passed), lint ok, build ok, check:dist ok; tabs-lock spec in chromium, firefox and webkit, twice each: 18 passed; e2e all five: 271 passed, 6 skipped, 6 failed (only the known WebKit Blob tests).
- Decisions: five M2-T12 lines in DECISIONS.md.
- Open / next: **`main.ts` is at 295 lines**: before M2-T13 or M2-T14 adds to it, move the import, export, templates and file-action wiring into its own module. Then M2-T13 and M2-T14.

## 2026-12-08 M2-T10 — Claude Code / Opus 5.5
- Done: five more templates (Resume/CV, Math Notes, Formal Letter, Slides, Thesis), all package-free, using only bundled fonts and compiling with no diagnostics, and the Templates dialog (`btn-templates` → `dialog-templates`, "Create" makes and opens a project). Also fixed M2-T06's switcher, which the header's `.switcher` style cut to 58 px. **Not committed.** Patch `13-M2-T10.patch`, message `feat(templates): five more templates and the templates dialog [M2-T10]`.
- Files: public/templates/{index.json,resume/,math-notes/,letter/,slides/,thesis/}, src/app/dialogs/templates.ts, src/app/{main.ts,project-loader.ts,explorer/explorer.ts,explorer/explorer.css,explorer/project-switcher.ts}, tests/e2e/{templates.spec.ts,explorer.spec.ts}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (314 passed), lint ok, build ok, check:dist ok, e2e all five: 262 passed, 6 skipped, 6 failed (only the WebKit Blob tests from M2-T08 and M2-T09).
- Decisions: five M2-T10 lines in DECISIONS.md.
- Open / next: M2-T12 (web locks), M2-T13 (history and trash), M2-T14 (storage durability; it should call `requestPersistence()` after a first import or template project too). `main.ts` is at 275 lines: the next task that grows it should move wiring out.

## 2026-12-08 M2-T09 — Claude Code / Opus 5.5
- Done: editor tabs with one CodeMirror state per open file (undo survives switches), the image viewer (`<img src=blob:>`, URL revoked when it goes; SVGs offer "Edit source"), the binary info panel with Download, middle-click, × and Delete to close, arrow keys between tabs. **Not committed.** Patch `12-M2-T09.patch`, message `feat(editor): tabs with per-file undo and binary viewers [M2-T09]`.
- Files: src/app/editor/{tabs-model.ts,tabs-model.test.ts,tabs.ts,viewers.ts,editor.ts,editor.css}, src/app/{main.ts,session.ts}, tests/e2e/tabs.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (314 passed), lint ok, build ok, check:dist ok. e2e all five: 236 passed, 6 skipped, 8 failed: 2 axe failures, fixed after the run (tabs, layout and explorer specs in chromium, firefox and webkit then: 53 passed, 1 failed); the other 6 are the WebKit Blob tests (5 from M2-T08, plus `tabs.spec.ts` › `other binaries show info and Download`).
- Decisions: six M2-T09 lines in DECISIONS.md.
- Open / next: M2-T09's last checkbox waits on the WebKit Blob decision. Next: M2-T10, M2-T12, M2-T13, M2-T14.

## 2026-12-08 M2-T11 — Claude Code / Opus 5.5
- Done: project export as `<project-slug>.zip` with `.typst-manifest.json` (Export dialog `export-zip`, and "Download project" in the project menu) and current-file export (`export-file`). Both save first. User files now download as `application/octet-stream` (spec §12.2 item 3), which also fixes M2-T07's Download action. **Not committed.** Patch `11-M2-T11.patch`, message `feat(export): project zip and current-file export [M2-T11]`.
- Files: src/core/{manifest.ts,manifest.test.ts}, src/app/{export-project.ts,dialogs/export.ts,main.ts,explorer/explorer.ts,explorer/actions.ts}, tests/e2e/{export-project.spec.ts,file-actions.spec.ts}, tests/support/projects.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (305 passed), lint ok, build ok, check:dist ok. e2e all five: 224 passed, 6 skipped, 5 failed (the M2-T08 WebKit Blob tests, unchanged); after the download-type fix, file-actions and export-project specs in chromium, firefox and webkit: 42 passed. Mobile projects run only `mobile.spec.ts`.
- Decisions: four M2-T11 lines in DECISIONS.md.
- Open / next: M2-T09 (editor tabs), M2-T10, M2-T12, M2-T13, M2-T14; the WebKit Blob decision from M2-T08.

## 2026-12-08 M2-T08 (blocked in WebKit) — Claude Code / Opus 5.5
- Done: the Import menu (files, folder, zip), a window-wide drop target, images pasted or dropped into the editor, the import report (with a "Change" select for the main file, spec §7.2 step 10) and the name-conflict dialog. Fixed on the way: a dropped file in WebKit (read through `getAsFile()`, `collect.ts`), a refused zip dropped on the window (it gave no report), a failed image save (it said nothing), and the 500-file test (it hung on a click the modal report blocked). **Not committed.** Patch `10-M2-T08.patch`, message `feat(import): import menu, drag and drop, paste and report dialog [M2-T08]`.
- Files: src/app/{import-ui.ts,dialogs/import-report.ts,dialogs/name-conflict.ts,editor/paste-image.ts,editor/paste-image.test.ts,editor/editor.ts,explorer/explorer.ts,explorer/context-menu.ts,explorer/explorer.css,main.ts,project-loader.ts,project-loader.test.ts,offline-warm.ts,offline-warm.test.ts}, src/import/{collect.ts,collect.test.ts}, tests/e2e/import.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (303 passed), lint ok, build ok, check:dist ok. e2e all five before the last edits: 212 passed, 6 skipped, 5 failed (all WebKit, below). After the last edits: import, explorer and file-actions specs in chromium, firefox and webkit: 82 passed, the same 5 WebKit tests failed.
- **Blocked, owner's decision (DECISIONS.md, last M2-T08 line):** WebKit won't store a Blob in IndexedDB in an ephemeral session ("Error preparing Blob/File data to be stored in object store"). Playwright's WebKit context is ephemeral, like a Safari private window; a persistent WebKit profile stores Blobs fine. So in Safari private windows any binary import or pasted image fails (the dock shows that message), and five WebKit import tests fail. Options:
  1. (Recommended) In `idb-store.ts`, write binary content as a Blob and, only when the browser refuses it, write the same record with the bytes as an `ArrayBuffer`; reading turns an `ArrayBuffer` back into a Blob, so `FileEntry.blob` stays a Blob for every caller and the database version doesn't change. Normal browsers keep Blobs on disk (lazily read); private Safari keeps bytes inline. Spec §15 would note the stored form.
  2. Always store bytes as `ArrayBuffer`. Simplest, but every `listFiles` (the session calls it after each action) then loads every image of the project into memory.
  3. Treat a refused Blob as blocked storage: M2-T14's in-memory fallback with `banner-storage`. Private-window work is then lost on reload, and the WebKit e2e projects would need a persistent context, because most specs reload.
- Persistence: done in M2-T14 (an import as a new project asks for it).
- Open / next: decide the WebKit option, then tick M2-T08's last box. M2-T09 to M2-T14 don't depend on M2-T08 and can go ahead. The tier-3 cross-review of M2-T05 is folded into the M2 release review.

## 2026-12-06 M2-T01 to M2-T07 — Claude Code / Opus 5.5 (entry written 2026-12-08)
- Done: the full project store (folders, rename, duplicate, trash), path rules, text-or-binary classification, the zip guard and zip worker, the import pipeline, the project switcher and file tree, and the file and folder actions. **Not committed.** Patches `03-M2-T01.patch` to `09-M2-T07.patch`, with their commit messages, in `docs/superpowers/plans/scratch/patches/README.md`.
- Checks (from the scratch ledger): at M2-T07, npm test (295 passed), lint ok, build ok, check:dist ok, e2e all five (190 passed, 6 skipped).
- Decisions: the M2-T01 to M2-T07 lines in DECISIONS.md.

## 2026-12-06 M3-T01 (done early) and M1-H1 — Claude Code / Opus 5.5
- Done: the engine no longer downloads on every visit in Safari. Measured on the live site: Playwright WebKit transferred the 11 MB (gzip) compiler again on every visit, because WebKit's HTTP cache won't keep a 30 MB file; Chromium kept it. M3-T01 is pulled forward, before M2, with the owner's go-ahead: the worker answers engine and font files from its own caches, and fills them with the warm-up after the first successful compile. Two departures from the card, both measured: a miss goes to the network untouched (a long download through the worker is cut by Firefox after about 60 s and by Chromium after 5 min), and a page request cancels the warm-up's download of the same file (else Chromium failed the page's download with `net::ERR_CACHE_WRITE_FAILURE`). The download text now waits 1 s, so a cached load shows nothing. M1-H1 fixes a flaky CSP test. **Not committed.** Patches and commit steps: `docs/superpowers/plans/scratch/patches/README.md`.
- Files: M3-T01: src/sw/{sw.ts,sw-logic.ts,sw-logic.test.ts}, src/app/{offline-warm.ts,offline-warm.test.ts,main.ts}, src/app/preview/preview.ts, scripts/{check-dist.mjs,cache-lists.test.ts}, tests/e2e/{offline.spec.ts,engine-cache.spec.ts}, tests/support/sw-caches.ts; plan checkboxes (M3 file), DECISIONS.md, handoff.md. M1-H1: tests/e2e/security.spec.ts.
- Checks: npm test (190 passed), lint ok, build ok, check:dist ok (also with BASE_PATH=/Mudrak/), e2e all five projects twice (133 passed, 6 skipped each), the worker specs under BASE_PATH=/Mudrak/ (33 passed). The review's slow-server experiment on the new worker: a 340 s font download completes in Firefox and Chromium (before: cut at 60 s and 313 s). After the second review's fix: Reload during an old warm-up navigates in 0.0–1.0 s in all three browsers (before: 53 s, 71 s, never); worker, security and perf specs 24 passed.
- Decisions: twelve lines dated 2026-12-06, M3-T01 and M1-H1 in DECISIONS.md.
- Open / next: deploy this first (commit the M1-H1 and M3-T01 patches on `hotfix-engine-cache`, merge into `main`, push). Visitors then see "A new version is ready." with Reload. In Safari the compiler (10.9 MB gzip) then downloads three times in that session (the visit under the old version, the page after Reload, and the warm-up), and never again for that engine version; a first visit under this version downloads it twice (page and warm-up). **Known issue, M1 code:** the review found that WebKit can't click the dock's Reload button, because the preview's SVG text layer (`div.tsel` in `#preview-host`) wins the hit test (screenshot: scratchpad `review2/logs/overlap-webkit.png`); Safari users get the update only once every tab is closed. Not fixed. A cross-family review of M3-T01 is still owed (its last checkbox is open). M3-T01's card no longer needs doing. Logs written inside the repo folder make vitest exit 1 (OneDrive); write them elsewhere.

## 2026-12-05 M1-T01 to M1-T13 (summary, condensed 2026-12-08) — Claude Code / Opus 5.5
- Done: milestone M1, committed on `m1-foundation` and merged into `main` as `v0.1.0` (tagged): scaffold, core types and messages, layout and chrome, the typst.ts engine worker (M1-T07), the virtualized SVG preview (M1-T08), the CodeMirror editor with diagnostics (M1-T09), the IndexedDB store and first-run template (M1-T10), PDF export (M1-T11), CSP, dist checks, shell service worker and deploy workflow (M1-T12), and the release checks (M1-T13), plus fixes from same-family reviews (M1-T07-R, M1-T08-R, M1-R).
- Checks at M1-T13: npm test (180 passed), lint ok, build ok, check:dist ok (also with BASE_PATH=/Mudrak/), e2e all five under BASE_PATH=/Mudrak/ (119 passed, 2 skipped).
- Decisions: the M1 lines in DECISIONS.md (read the M1-T08 ones before touching the preview: WebKit link hit-testing goes through `elementsFromPoint`).
- Still owed from M1: cross-family reviews (index §2.5) of M1-T07, M1-T08 and the milestone. The Academic Paper template gives two pages, not three.

## 2026-12-05 setup — owner
- Done: added the agent kit (spec, plan, engine notes, agent rules) on `main`. There is no code yet.
- Files: AGENTS.md, CLAUDE.md, GEMINI.md, .gitignore, DECISIONS.md, handoff.md, docs/
- Checks: none yet (no package.json until M1-T01).
- Decisions: D1–D9 and O-1–O-4 in DECISIONS.md.
- Open / next: M1-T01 on a new branch `m1-foundation` (`git switch -c m1-foundation main`). Skip the AGENTS.md §1.7 preflight until M1-T01 has created package.json.
