# Handoff

The newest entry goes at the top. See AGENTS.md §10 for the format.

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

## 2026-12-05 M1-T13 — Claude Code / Opus 5.5
- Done: M1 release checks: the perf test (editor ready and first preview), the whole suite under `BASE_PATH=/Mudrak/` in all five projects, the D3 confirmation, the perf medians, version 0.1.0. **Not committed:** commit message `release: v0.1.0 foundation and engine [M1-T13]`, then the owner tags it: `git tag v0.1.0`.
- Files: tests/e2e/perf.spec.ts, src/app/main.ts (the two marks), package.json, package-lock.json (version); plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (180 passed), lint ok, build ok, check:dist ok (also with BASE_PATH=/Mudrak/), e2e all five projects under BASE_PATH=/Mudrak/ (119 passed, 2 skipped: the perf test outside Chromium)
- Review focus, each with its passing test:
  1. Subpath: the whole suite under `BASE_PATH=/Mudrak/` (above), and `BASE_PATH=/Mudrak/ node scripts/check-dist.mjs`.
  2. CSP: every spec runs through `tests/support/csp.ts`, which fails on any violation; none occurred.
  3. Typing while the engine downloads: `editor.spec.ts` › `types while engine loads`.
  4. Hostile link: `preview.spec.ts` › `blocks javascript links`, and `security.spec.ts` › `an SVG image with a script runs nothing`.
  5. Long document: `preview.spec.ts` › `keeps at most 12 pages rendered`.
- M1 gates (spec §17): templates compile in Chromium, Firefox and WebKit (`first-run.spec.ts` › `first visit shows the compiled template`); PDF downloads (`export.spec.ts`); `sys.version` (`engine.spec.ts`); no CSP violations (the fixture); subpath e2e passes; budgets pass (`check:dist`, `perf.spec.ts`); D3 and the render method are recorded in DECISIONS.md.
- Decisions: five M1-T13 lines in DECISIONS.md.
- Open / next: the owner's manual checks (merge into `main` and push with tags; Pages source GitHub Actions; open the site in Chrome, Safari and Firefox). Still owed: cross-family reviews of M1-T07, M1-T08 and the milestone. Then M2 on branch `m2-projects-import`.

## 2026-12-05 M1-R — Claude Code / Opus 5.5
- Done: fixed all twelve findings of a fresh-context review of M1 (same model family, so the cross-family milestone review is still owed). Key fixes: a stale index.html in the precache, a lost project when localStorage is full or blocked, the last keystrokes lost on reload, CI deploying a build it hadn't checked. **Not committed:** commit message `fix: address review of M1 [M1-R]`.
- Files: src/sw/{sw.ts,sw-logic.ts,sw-logic.test.ts}, src/app/{settings.ts,settings.test.ts,sw-register.ts,sw-register.test.ts,project-loader.ts,project-loader.test.ts,shortcuts.ts,shortcuts.test.ts,main.ts}, scripts/check-dist.mjs, playwright.config.ts, .github/workflows/deploy.yml; DECISIONS.md, handoff.md
- Checks: npm test (180 passed), lint ok, build ok, check:dist ok, e2e all five projects (118 passed)
- Decisions: eight M1-R lines in DECISIONS.md.
- Open / next: M1-T13 (release).

## 2026-12-05 M1-T12 — Claude Code / Opus 5.5
- Done: the production CSP (first element in `<head>`, exact), a shell service worker with content-hashed cache ids, the update prompt, the framed-page guard, `404.html`, the full `check:dist` (budgets, base path, CSP, inline scripts, shell list, WASM sizes), the SHA-pinned deploy workflow and Dependabot. Every e2e test now fails on any CSP violation. **Not committed:** commit message `build: CSP, dist checks, shell service worker and deploy workflow [M1-T12]`.
- Files: tsconfig.sw.json, tsconfig.json, vite.config.ts, package.json, 404.html, scripts/{vite-plugins.ts,cache-lists.ts,cache-lists.test.ts,check-dist.mjs}, src/sw/{sw.ts,sw-logic.ts,sw-logic.test.ts}, src/app/{sw-register.ts,sw-register.test.ts,frame-guard.ts,frame-guard.test.ts,main.ts,shell.css,dialogs/export.ts}, tests/support/csp.ts, tests/e2e/{security,network}.spec.ts and every other spec (CSP fixture), .github/{workflows/deploy.yml,dependabot.yml}; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (168 passed), lint ok, build ok, check:dist ok (also with BASE_PATH=/Mudrak/), e2e all five projects (118 passed)
- Decisions: fourteen M1-T12 lines in DECISIONS.md.
- Open / next: M1-T13 (M1 release): the full suite with BASE_PATH=/Mudrak/, the D3 line, and the local tag `v0.1.0`, which the owner creates. Cross-family reviews of M1-T07 and M1-T08 are still open.

## 2026-12-05 M1-T11 — Claude Code / Opus 5.5
- Done: PDF export from the worker (transferred bytes), downloaded as `<project-slug>.pdf` through `<a download>` with a revoked object URL; the accent Export button in the dock opens the Export dialog; Mod+Shift+E exports at once. **Not committed:** commit message `feat(export): PDF export from the worker [M1-T11]`.
- Files: src/app/{download.ts,download.test.ts,dialogs/export.ts,main.ts,project-loader.ts,shell.css}, src/engine/{compiler.ts,client.ts,client.test.ts,engine.worker.ts}, tests/e2e/export.spec.ts; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (150 passed), lint ok, build ok, check:dist ok, e2e all five projects (106 passed)
- Decisions: five M1-T11 lines in DECISIONS.md.
- Open / next: M1-T12 (hardening and CI), tier 3. Before it, the owner commits M1-T03 to M1-T11 and arranges the cross-family reviews of M1-T07 and M1-T08.

## 2026-12-05 M1-T10 — Claude Code / Opus 5.5
- Done: IndexedDB version 1 (all nine stores), the project store (atomic create, text and binary writes with SHA-256), the Academic Paper template, and the first-run and later-visit loader with autosave (400 ms, Mod+S at once, flushed when the page is hidden). A first visit shows the compiled template, and edits survive a reload. **Not committed:** commit message `feat(storage): IndexedDB project store and first-run template [M1-T10]`.
- Files: src/core/{hash.ts,hash.test.ts}, src/storage/{db.ts,project-store.ts,idb-store.ts,idb-store.test.ts}, src/app/{project-loader.ts,main.ts}, src/app/editor/editor.ts (tabindex), public/templates/{index.json,academic-paper/main.typ,academic-paper/refs.bib,academic-paper/figure.svg}, tests/e2e/{first-run,editor,engine,preview,mobile,chrome}.spec.ts, package.json, package-lock.json; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (147 passed), lint ok, build ok, check:dist ok, e2e all five projects (100 passed)
- Decisions: eleven M1-T10 lines in DECISIONS.md. **The owner should know:** the template gives two pages, not three, so the first-run test expects two or more (first line).
- Open / next: M1-T11 (PDF export). The engine still answers `exportPdf` with an error.

## 2026-12-05 M1-T08-R — Claude Code / Opus 5.5
- Done: fixed three minor findings from a fresh-context review of M1-T08 (same model family, so the cross-family review is still owed): location links in definitions lose their inline handler too, a failed page render is reported once and not retried every frame, and on phones the preview keeps its page across a recompile while hidden. Two findings are deferred (typst.ts CSS scoping, worker-side hashing). **Not committed:** commit message `fix: address review of M1-T08 [M1-T08-R]`.
- Files: src/engine/{svg-pages.ts,svg-pages.test.ts}, tests/fixtures/svg-samples.json, src/app/preview/{pages.ts,preview.ts}, tests/e2e/mobile.spec.ts; DECISIONS.md, handoff.md
- Checks: npm test (147 passed), lint ok, build ok, check:dist ok, e2e chromium (29 passed); preview.spec.ts passes in firefox and webkit (14 passed), mobile.spec.ts in mobile-chrome and mobile-safari (4 passed)
- Decisions: seven M1-T08-R lines in DECISIONS.md, two of them deferred.
- Open / next: M1-T10, in progress.

## 2026-12-05 M1-T09 — Claude Code / Opus 5.5
- Done: CodeMirror 6 Typst editor (line numbers, bracket matching, auto-close, history, search and replace, comment toggle, lint marks, wrap toggle), the debounced compile scheduler feeding the preview, the diagnostics summary and list with jump-to-line, and the status bar (cursor, words, Typst version, compile time). The editor works while the engine downloads. **Not committed:** commit message `feat(editor): CodeMirror Typst editor with debounced compile and diagnostics [M1-T09]`.
- Files: src/engine/{scheduler.ts,scheduler.test.ts}, src/core/{words.ts,words.test.ts}, src/app/editor/{editor.ts,editor.css,typst-lang.ts,typst-lang.test.ts,lint.ts,lint.test.ts}, src/app/{diagnostics-view.ts,status.ts,main.ts}, tests/e2e/editor.spec.ts, package.json, package-lock.json; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (134 passed), lint ok, build ok, check:dist ok, e2e chromium (29 passed); editor.spec.ts also passes in firefox and webkit (8 passed)
- Decisions: ten M1-T09 lines in DECISIONS.md.
- Open / next: M1-T10 (project storage and first run). `main.ts` still opens the starter document (`STARTER`); M1-T10 replaces it with the Academic Paper template and sets `status-save`. M1-T08 still needs its cross-review.

## 2026-12-05 M1-T08 — Claude Code / Opus 5.5
- Done: virtualized SVG preview: placeholders sized from page sizes, at most 12 pages rendered (the nearest within one screen), pages replaced only when their SVG changes, scroll anchor kept across recompiles and zoom, fit width, fit page and zoom steps (persisted), Ctrl/Cmd+wheel, page navigation, link guard, error badge, engine progress. The worker answers `renderPages` by splitting one full SVG (`js: false`). **Not committed:** commit message `feat(preview): virtualized SVG pages with zoom and link guard [M1-T08]`.
- Files: src/app/preview/{preview.ts,pages.ts,zoom.ts,zoom.test.ts,links.ts,links.test.ts,preview.css}, src/engine/{svg-pages.ts,svg-pages.test.ts,renderer.ts,client.ts,client.test.ts,engine.worker.ts}, src/app/main.ts, tests/e2e/preview.spec.ts, tests/fixtures/docs/{long.typ,links.typ}, tests/fixtures/svg-samples.json; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (116 passed), lint ok, build ok, check:dist ok, e2e chromium (25 passed); preview.spec.ts and engine.spec.ts also pass in firefox and webkit (26 passed)
- Decisions: fifteen M1-T08 lines in DECISIONS.md. Read them before M1-T09: the test hook has `preview`, main.ts shows a starter document until M1-T10, and links in WebKit go through `elementsFromPoint`.
- Open / next: **tier 3 — needs a cross-review by a model from another family (index prompt 2.5.1); its last plan checkbox is still open.** Then M1-T09 (editor and compile loop): call `preview.show(result)` with every compile result; the badge scrolls `#diagnostics-summary` into view.

## 2026-12-05 M1-T07-R — Claude Code / Opus 5.5
- Done: fixed seven findings from a fresh-context review of M1-T07 (same model family, so the cross-family review is still owed): the font check is a GET (works offline behind the service worker), failed queries no longer leak WASM memory, requests fail at once after a fatal engine error, failed fire-and-forget messages surface, and the render session opens before project files load. **Not committed:** commit message `fix: address review of M1-T07 [M1-T07-R]`.
- Files: src/engine/{client.ts,client.test.ts,compiler.ts,compiler.test.ts,fonts.ts,fonts.test.ts,engine.worker.ts}, src/core/diagnostics.test.ts, tests/fixtures/diagnostics.json, tests/e2e/engine.spec.ts; DECISIONS.md, handoff.md
- Checks: npm test (89 passed), lint ok, build ok, check:dist ok, e2e chromium (18 passed); engine.spec.ts also passes in firefox and webkit (12 passed)
- Decisions: seven M1-T07-R lines in DECISIONS.md, one of them deferred (Chrome WASM code cache).
- Open / next: M1-T08. M1-T09 must treat a diagnostic with `path: ''` as not clickable.

## 2026-12-05 M1-T07 — Claude Code / Opus 5.5
- Done: typst.ts engine in a module worker (compile with warnings kept, query, page sizes, lazy fonts), the page-side `EngineClient` (module compiled on the page with byte progress, replies routed by reqId), normalised diagnostics pinned by real engine samples, and the `?e2e=1` test hook. **Not committed:** commit message `feat(engine): typst.ts worker with compile, diagnostics and page sizes [M1-T07]`.
- Files: tsconfig.worker.json, src/engine/{engine.worker.ts,compiler.ts,renderer.ts,fonts.ts,client.ts,client.test.ts}, src/core/{diagnostics.ts,diagnostics.test.ts}, src/app/{test-hook.ts,main.ts}, tests/e2e/engine.spec.ts, tests/fixtures/diagnostics.json, package.json (`build`); plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (75 passed), lint ok, build ok, check:dist ok, e2e chromium (17 passed); engine.spec.ts also passes in firefox and webkit (10 passed)
- Decisions: thirteen M1-T07 lines in DECISIONS.md. Read them before M1-T08 and M1-T09: lazy fonts are `{ ...info, url }`, columns are code points, the download total can be 0.
- Open / next: **tier 3 — needs a cross-review by a model from another family (index prompt 2.5.1) before or after the owner commits; its plan checkbox is still open.** Then M1-T08 (preview): the worker answers `renderPages`, `exportPdf` and `addPackage` with an error until M1-T08, M1-T11 and M3-T05 add them.

## 2026-12-05 M1-T06 — Claude Code / Opus 5.5
- Done: vendored the 17 default fonts from typst-assets v0.15.1 (9.3 MiB) with a SHA-256 lock, a lazy font manifest built with `getFontInfo` in Node, and the three licences. **Not committed:** commit message `feat(fonts): vendor Typst default fonts with manifest and licences [M1-T06]`.
- Files: scripts/{fetch-fonts.mjs,fonts.lock.json,font-manifest.mjs,fonts.test.ts}, public/fonts/ (17 fonts, manifest.json, LICENSES/{OFL-Libertinus.txt,GUST-NewCM.txt,DejaVu.txt}), package.json; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (59 passed), lint ok, build ok, check:dist ok
- Decisions: four M1-T06 lines in DECISIONS.md.
- Open / next: M1-T07 (engine worker), tier 3. Notes for it: register fonts with `loadFonts(manifest.fonts.map(f => ({ info: f.info, url: BASE_URL + 'fonts/' + f.file })))`; lazy fonts fail silently with empty bytes; wasm-bindgen logs "using deprecated parameters for the initialization function" when `getModule` returns raw bytes (harmless).

## 2026-12-05 M1-T05 — Claude Code / Opus 5.5
- Done: installed typst.ts 0.8.0-rc4 (three packages), checked every line of the engine notes against `node_modules` (28 ok, 8 changed, none left `[?]`), recorded the WASM sizes. Nothing in spec §6 breaks. **Not committed:** commit message `docs(engine): verify typst.ts API notes and record engine sizes [M1-T05]`.
- Files: package.json, package-lock.json, docs/notes/typst-ts-api.md, src/repo.test.ts, scripts/measure-engine.mjs, scripts/engine-sizes.json; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (54 passed), lint ok, build ok
- Decisions: nine M1-T05 lines in DECISIONS.md.
- Open / next: M1-T06 (default fonts). M1-T07 must remember: lazy fonts fail silently (empty bytes), `inputs` must always be passed, `data_selection` needs all four fields.

## 2026-12-05 M1-T04 — Claude Code / Opus 5.5
- Done: three-card studio layout (Explorer, Editor with status bar, Preview with the "Sync & export" dock), two keyboard splitters, phone tabs, remembered layout and dock state, Mod+\ toggles the explorer. **Not committed:** commit message `feat(app): three-card studio layout with splitters and phone tabs [M1-T04]`.
- Files: src/app/{layout-math.ts,layout-math.test.ts,splitter.ts,splitter.test.ts,layout.ts,shell.css,main.ts}, tests/e2e/{layout.spec.ts,mobile.spec.ts}; plan checkboxes (also the M1-T01 browser-install step), DECISIONS.md, handoff.md
- Checks: npm test (53 passed), lint ok, build ok, check:dist ok, e2e chromium + mobile-chrome (13 passed, axe clean)
- Decisions: six lines in DECISIONS.md (one M1-T01, five M1-T04).
- Open / next: M1-T05 (engine API notes). Firefox and WebKit are installed now.

## 2026-12-05 M1-T03 — Claude Code / Opus 5.5
- Done: ported gati-chitra's header, tokens, theme switch and control styles, with the ucorz mark and "Mudrak"; added the settings helpers and `escapeXml`. Fixed the My Other Tools entries overlapping (a gati-chitra bug). **Not committed:** commit message `feat(app): port gati-chitra header, tokens and theme [M1-T03]`.
- Files: src/app/{tokens.css,chrome.css,style.css,icons.ts,message.ts,scheme.ts,scheme.test.ts,chrome.ts,chrome.test.ts,settings.ts,settings.test.ts,main.ts}, src/core/{escape.ts,escape.test.ts}, public/theme-init.js, public/brand/ucorz.svg, tests/e2e/chrome.spec.ts, index.html, package.json, package-lock.json; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (40 passed), lint ok, build ok, check:dist ok, e2e chromium (7 passed)
- Decisions: five M1-T03 lines in DECISIONS.md.
- Open / next: M1-T04 (studio layout). `public/brand/ucorz.svg` is the placeholder until the owner supplies the logo.

## 2026-12-05 M1-T02 — Claude Code / Opus 5.5
- Done: core contracts: constants, messages, data types and the engine worker protocol, with tests. **Not committed:** the owner commits. The commit message is `feat(core): constants, messages, types and engine protocol [M1-T02]`.
- Files: src/core/constants.ts, src/core/messages.ts, src/core/types.ts, src/engine/protocol.ts, src/core/constants.test.ts, src/core/messages.test.ts; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (22 passed), lint ok, build ok
- Decisions: four M1-T02 lines in DECISIONS.md (marker word split in the test, message parameter types, no key for the `Reload` button, `satisfies` on `MSG.sync`).
- Open / next: M1-T03 (header, tokens and theme) once the owner has committed. Index §8 lets M1-T05 run alongside M1-T03 in a worktree, at the owner's choice.

## 2026-12-05 M1-T01 — Claude Code / Opus 5.5
- Done: bootstrapped npm, TypeScript 7, Vite 8, Vitest, Playwright and oxlint on branch `m1-foundation`; repo tests and a smoke e2e test. **Not committed:** the owner makes every `git add`, commit and push. The commit message is `chore: bootstrap Mudrak repository [M1-T01]`.
- Files: package.json, package-lock.json, .npmrc, .nvmrc, LICENSE, tsconfig.json, vite.config.ts, playwright.config.ts, index.html, src/vite-env.d.ts, src/app/main.ts, src/repo.test.ts, tests/e2e/smoke.spec.ts, scripts/check-dist.mjs, .env, .env.example; plan checkboxes, DECISIONS.md, handoff.md
- Checks: npm test (10 passed), lint ok, build ok, check:dist ok, e2e chromium (1 passed)
- Decisions: three M1-T01 lines in DECISIONS.md (line-count test covers test files, viewport content, changes left uncommitted).
- Open / next: M1-T02 (core contracts), once the owner has committed M1-T01. The reference app is cloned at `../gati-chitra-ref`. Node is 26 (`.nvmrc`). Chromium 1255 is installed for Playwright. Firefox 1572 and WebKit 2388 were still downloading at the end of the session, so their plan step stays unticked: run `npx playwright install firefox webkit` if they're missing, before any run across all browsers (M1-T13 at the latest). Because the owner commits, the AGENTS.md §1.6 check only sees a task as done after their commit: check this file and `git status` first.

## 2026-12-05 setup — owner
- Done: added the agent kit (spec, plan, engine notes, agent rules) on `main`. There is no code yet.
- Files: AGENTS.md, CLAUDE.md, GEMINI.md, .gitignore, DECISIONS.md, handoff.md, docs/
- Checks: none yet (no package.json until M1-T01).
- Decisions: D1–D9 and O-1–O-4 in DECISIONS.md.
- Open / next: M1-T01 on a new branch `m1-foundation` (`git switch -c m1-foundation main`). Skip the AGENTS.md §1.7 preflight until M1-T01 has created package.json.
