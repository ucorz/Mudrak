# Handoff

The newest entry goes at the top. See AGENTS.md §10 for the format.

## 2026-12-09 M4-C1 — Claude Code / Opus 5.5
- Done (owner's go-ahead on `M4-T05: blocked`): a fourth service-worker cache, `mudrak-tools-<toolsId>`, for WASM that isn't the engine's (the formatter's, from M4-T05). Served cache-first once held, filled by the warm-up after the engine and fonts. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/13-M4-C1.patch` (after 12), message `feat(sw): a cache of its own for lazily loaded tools' WASM [M4-C1]`.
- Files: src/sw/{sw.ts,sw-logic.ts,sw-logic.test.ts}, scripts/{cache-lists.ts,cache-lists.test.ts,check-dist.mjs,vite-plugins.ts}, tests/support/sw-caches.ts, docs/superpowers/specs/2026-12-05-mudrak-design.md (§7.3, §8.1); DECISIONS.md, handoff.md.
- Checks: npm test (657 passed), lint ok, build ok, check:dist ok (sw.js 2.7 KB); `BASE_PATH=/Mudrak/` e2e chromium, pwa + engine-cache + offline specs: 10 passed. The full five-browser run follows with M4-T05.
- Decisions: one `M4-C1` line.
- Open / next: M4-T05.

## 2026-12-09 M4-D1 — Claude Code / Opus 5.5
- Done (owner: "Do what you feel is necessary" on the open questions): reworded `MSG.diagnosticCopied` and `MSG.openFailed`, kept `MSG.copyFailed`, and kept both M4-T01 departures from its card. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/12-M4-D1.patch`, message `chore: settle M4 message wording and the M4-T01 card questions [M4-D1]`.
- Files: src/core/messages.ts; DECISIONS.md, handoff.md.
- Checks: npm test (656 passed), lint ok, build ok.
- Decisions: two `M4-D1` lines.
- Open / next: M4-C1 (the tools cache for the formatter's WASM), then M4-T05.

## 2026-12-09 M4-H2 — Claude Code / Opus 5.5
- Done: Backspace between an auto-closed pair (`()`, `[]`, …) now deletes both halves; before, it left the closing one (since M1-T09: the default keys outranked the bracket keys). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/11-M4-H2.patch` (after 10), message `fix(editor): Backspace deletes both halves of an auto-closed pair [M4-H2]`.
- Files: src/app/editor/typst-lang.ts, tests/e2e/editor.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (656 passed), lint ok, build ok, check:dist ok (initial JS 144.8 of 155 KB); the new test failed first; `BASE_PATH=/Mudrak/` e2e all five: 516 passed, 16 skipped, 0 failed.
- Decisions: one `M4-H2` line.
- Open / next: as in the session summary below: M4-T05 waits on the formatter's cache decision; M4-T09 (tier 3) and M4-T11 remain.

## 2026-12-09 M4-B1 — Claude Code / Opus 5.5
- Done (owner's decision: raise the initial-JS budget, optimised first): seven dialogs that were imported eagerly now load on first opening (History, Trash, Storage, Templates, Export, the import report, the name-conflict dialog), and so do the import planner and runner. Initial JS went from 149.3 to 144.8 KB. The budget is now 155 KB in `check-dist.mjs`, spec §13 and index §3.3. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/10-M4-B1.patch` (after 09), message `perf(app): load dialogs on first use and raise the initial JS budget to 155 KB [M4-B1]`.
- Files: src/app/{lazy.ts,lazy.test.ts,history-ui.ts,storage-banners.ts,project-ui.ts,import-ui.ts,pdf-export.ts}, src/app/dialogs/export.ts, src/core/messages.ts, scripts/check-dist.mjs, docs/superpowers/specs/2026-12-05-mudrak-design.md (§13 budget row), docs/superpowers/plans/2026-12-05-mudrak-00-index.md (§3.3 budget row), DECISIONS.md, handoff.md.
- Checks: npm test (656 passed), lint ok, build ok, check:dist ok (initial JS 144.8 of 155 KB); `BASE_PATH=/Mudrak/` e2e all five: 513 passed, 16 skipped, 0 failed.
- Decisions: two `M4-B1` lines. **For the owner:** the wording of `MSG.openFailed`; and an option kept for later: about 20 KB more would come from loading CodeMirror's commands late, at the cost of undo for edits typed before the language chunk arrives.
- Open / next: M4-H2 (Backspace between a bracket pair, found while measuring).

## 2026-12-09 M4 session summary (owner away) — Claude Code / Opus 5.5
- Done and packaged, **none committed**: M4-T01, T02, T03, T04, T06, T07, the fix M4-H1, T08 and T10, then (after the owner's answer on the budget) M4-B1 and the fix M4-H2: eleven patches in `docs/superpowers/plans/scratch/patches-m4/` (README there: order, commit messages, how to commit one task at a time). The working tree holds all eleven applied, on `m4-editor-folders`. The chain applies to `7cdab06` with plain `git apply` and rebuilds every changed file (checked after each patch).
- Last full check: npm test (656 passed), lint ok, build ok, check:dist ok (initial JS 144.8 of 155 KB); `BASE_PATH=/Mudrak/` e2e all five: 516 passed, 16 skipped, 0 failed.
- **Owner's decisions needed:** (1) M4-T05 is blocked on where the service worker caches the formatter's `.wasm` (DECISIONS `M4-T05: blocked`, recommendation there). (2) Decided: the budget is 155 KB after trimming (M4-B1); `MSG.openFailed`'s wording is new. (3) Wording of the new messages `MSG.diagnosticCopied` and `MSG.copyFailed` (M4-T04). (4) Two deviations from cards: the table snippet's `${1:2}` and snippets only at a line start (M4-T01).
- Not started: M4-T09 (live folders, tier 3: needs the strongest model and a cross-family review; `main.ts` is at 298 lines, so its wiring needs a module of its own), M4-T11 (release, after T05 and T09). Cross-family reviews are still owed for M1-T07, M1-T08, M1, M3-T01, M2 and M3, and now for M4.
- Manual checks for the owner when convenient: on the deployed site after merging, Safari's clipboard for "Copy share link" and "Copy diagnostic info" (the e2e reads the clipboard only in Chromium), and opening a `.typ` file from Finder with the installed app in Chrome (the e2e stands in for the OS).

## 2026-12-09 M4-T10 — Claude Code / Opus 5.5
- Done: the installed app opens `.typ` and `.zip` files from the OS (manifest `file_handlers`, the File Handling API's `launchQueue`): a `.typ` becomes a project named after it and opens; a `.zip` is imported as a new project with its report; other files are ignored. Both pass the import checks. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/09-M4-T10.patch` (after 08), message `feat(app): open .typ and .zip files from the OS [M4-T10]`.
- Files: src/app/{file-launch.ts,file-launch.test.ts,import-ui.ts,project-ui.ts}, public/manifest.webmanifest, scripts/check-dist.mjs, tests/e2e/file-launch.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (654 passed), lint ok, build ok, check:dist ok (initial JS 149.3 of 150 KB); `BASE_PATH=/Mudrak/` e2e all five: 513 passed, 16 skipped, 0 failed.
- Decisions: two `M4-T10` lines.

## 2026-12-09 M4-T08 — Claude Code / Opus 5.5
- Done: share links. The dock's Share button (`btn-share`, palette "Copy share link") copies a `#share=…` link for a one-file project (deflate-raw, base64url, at most 32,000 characters); a project with more files is told to export a zip. Opening a link creates "Shared document" (origin `link`, never synced) and takes the hash off the address; a damaged or oversized link opens the last project with a message, and inflation stops at 1 MiB. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/08-M4-T08.patch` (after 07), message `feat(share): share links for single-file documents [M4-T08]`.
- Files: src/core/{share.ts,share.test.ts,messages.ts}, src/app/{share-ui.ts,project-loader.ts,project-loader.test.ts,pdf-export.ts,main.ts}, tests/e2e/share.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (650 passed), lint ok, build ok, check:dist ok (initial JS 149.1 of 150 KB; the share codec is a 0.8 KB lazy chunk); `BASE_PATH=/Mudrak/` e2e all five: 504 passed, 16 skipped, 0 failed (this run also confirms M4-H1: `offline before the engine is cached` passed).
- Decisions: four `M4-T08` lines. **For the owner: 0.9 KB of initial JS is left** for M4-T05, T09, T10 and T11.
- Open / next: M4-T10 (OS file handlers). M4-T09 (live folders) is tier 3.

## 2026-12-09 M4-H1 — Claude Code / Opus 5.5
- Done: an engine start that fails right after the network returns is tried again (after 1, 3 and 6 s) before the dock says the engine failed. The `online` event can come before requests go through, and the single immediate restart then failed for good (an older race, also on `7cdab06`; M4 timing made the e2e test hit it). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/07-M4-H1.patch` (after 06), message `fix(engine): try the start again when it fails right after going online [M4-H1]`.
- Files: src/app/engine-offline.ts, src/app/engine-offline.test.ts; DECISIONS.md, handoff.md.
- Checks: engine-offline unit tests (5 passed, the 2 new ones failed first); `offline before the engine is cached` and an immediate-online probe in Chromium: 12 passed of 12 (the probe was deleted). The full run follows with M4-T08.
- Decisions: one `M4-H1` line.

## 2026-12-09 M4-T07 — Claude Code / Opus 5.5
- Done: Present mode (`btn-present`, palette "Present"): one page at a time over everything, full screen where the browser allows, arrows, space, PageUp/PageDown, Home/End and a click to move, Esc to close; pages are shown through `<img src=blob:>`, the next one rendered ahead. Inverted pages (`btn-invert`, palette "Invert pages"): a CSS filter on the pages, remembered across reloads. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/06-M4-T07.patch` (after 05), message `feat(preview): present mode and inverted pages [M4-T07]`.
- Files: src/app/preview/{present.ts,present.css,present-nav.ts,present-nav.test.ts,preview.ts,preview.css}, tests/e2e/present.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (637 passed), lint ok, build ok, check:dist ok (initial JS 148.3 of 150 KB; present mode is a 1 KB lazy chunk); present spec in three browsers, three times each: 18 passed. `BASE_PATH=/Mudrak/` e2e all five: 496 passed, 14 skipped, 1 failed: `pwa.spec.ts` › `offline before the engine is cached` (Chromium). That is an older race, not this task: the base commit `7cdab06` fails the same steps 2 times in 3 when going online right after the offline message; fixed in M4-H1 (next entry).
- Decisions: two `M4-T07` lines.
- Open / next: M4-H1, then M4-T08 (share links).

## 2026-12-09 M4-T06 — Claude Code / Opus 5.5
- Done: PNG and SVG page export from the Export dialog ("Pages as images": scale 1×/2×/3×, current page or all pages; `export-png`, `export-svg`). One page gives one file (`<slug>-p01.png`), several a zip (`<slug>-png.zip`, `<slug>-svg.zip`). PNG is the worker's SVG drawn on a canvas on the page, without the invisible text-selection layer (it taints the canvas); the scale is clamped to the browsers' canvas limits. Palette: "Export pages as PNG or SVG…". **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/05-M4-T06.patch` (after 04), message `feat(export): PNG and SVG page export [M4-T06]`.
- Files: src/app/{export-images.ts,export-images.test.ts,pdf-export.ts,main.ts,style.css}, src/app/dialogs/export.ts, src/app/preview/preview.ts, tests/e2e/export-images.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (633 passed), lint ok, build ok, check:dist ok (initial JS 148.1 of 150 KB; the export code is a 0.9 KB lazy chunk); `BASE_PATH=/Mudrak/` e2e all five: 491 passed, 14 skipped, 0 failed.
- Decisions: four `M4-T06` lines.
- Open / next: M4-T07 (Present mode and inverted pages). Initial JS has 1.9 KB left.

## 2026-12-09 M4-T05 blocked — Claude Code / Opus 5.5
- **Owner's decision needed:** where the service worker caches the formatter's `.wasm` (574 KB). Every option changes the cache rules (AGENTS.md §6.4); the options and the recommendation (a cache of its own for lazy tools) are in the `M4-T05: blocked` line of DECISIONS.md. The package itself works as the card says (checked in Node).
- Nothing of M4-T05 is in the tree: the install was undone (`npm uninstall`; `package.json` and `package-lock.json` match M4-T04, `npm ls --all` exits 0).
- Open / next: M4-T06 (PNG and SVG export), then M4-T07, M4-T08, M4-T10 (the same parallel lane). M4-T05 resumes after the decision.

## 2026-12-09 M4-T04 — Claude Code / Opus 5.5
- Done: the palette (`dialog-palette`, lazy): commands (Mod+Shift+P, F1), quick open (Mod+P) and find in project (Mod+Shift+F, hits grouped by file, a click jumps to the line and column). Seventeen commands, each registered by the module that owns it, only where the feature is available, including "Insert symbol…" and "Copy diagnostic info" (versions, browser, last error, with anything like a token removed). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/04-M4-T04.patch` (after 03), message `feat(app): command palette, quick open and find in project [M4-T04]`.
- Files: src/core/{fuzzy.ts,fuzzy.test.ts,search.ts,search.test.ts,messages.ts}, src/app/{commands.ts,commands.test.ts,app-commands.ts,diagnostic-info.ts,diagnostic-info.test.ts,message.ts,message.test.ts,shortcuts.ts,shortcuts.test.ts,shortcut-listener.ts,project-ui.ts,main.ts}, src/app/dialogs/{palette.ts,palette.css}, src/app/editor/editor.ts, src/app/explorer/explorer.ts, tests/e2e/palette.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (626 passed), lint ok, build ok, check:dist ok (initial JS 147.6 of 150 KB; the palette is a 2 KB lazy chunk); `BASE_PATH=/Mudrak/` e2e all five: 485 passed, 14 skipped, 0 failed (after fixing the search group order, which failed once in the first run).
- Decisions: six `M4-T04` lines. **For the owner:** the wording of the two new messages, `MSG.diagnosticCopied` and `MSG.copyFailed`. Initial JS has 2.4 KB left for M4-T05 to M4-T11.
- Open / next: M4-T05 (formatter, editor settings, shortcuts and Help; adds `@typstyle/typstyle-wasm-bundler` 0.15.3). Its Help table needs the palette's shortcuts and CodeMirror's completion keys. Later tasks register their features with `registerCommand`. `main.ts` is at 298 lines.

## 2026-12-09 M4-T03 — Claude Code / Opus 5.5
- Done: the Outline tab: headings (`= …` lines and `#heading(…)[…]`) from the main file through its `#include`s, in document order, each file once, skipping raw blocks and comments; indented by level; a click opens the file at the heading's line. It loads on first view and rebuilds after each compile while it shows. `main.ts`'s save-on-leave handlers moved into `project-loader.ts` (`saveOnLeave`) to keep `main.ts` under 300 lines (now 292). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/03-M4-T03.patch` (after 02), message `feat(explorer): outline from headings across includes [M4-T03]`.
- Files: src/core/{outline.ts,outline.test.ts}, src/app/explorer/{outline-view.ts,explorer.ts,explorer.css}, src/app/{project-ui.ts,main.ts,project-loader.ts,project-loader.test.ts}, tests/e2e/outline.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (610 passed), lint ok, build ok, check:dist ok (initial JS 146.4 of 150 KB; the outline is a 1.1 KB lazy chunk); `BASE_PATH=/Mudrak/` e2e all five: 466 passed, 12 skipped, 0 failed.
- Decisions: three `M4-T03` lines.
- Open / next: M4-T04 (palette, quick open, find in project).

## 2026-12-09 M4-T02 — Claude Code / Opus 5.5
- Done: the symbol data (1,189 symbols from codex 0.3.0, which Typst 0.15.1 pins; deprecated ones left out) generated by `npm run symbols` into `src/app/editor/symbols.json`; `sym.` completion with each glyph; the symbol picker (`dialog-symbols`, search by name or glyph, Enter takes the first match) from a new "Insert symbol" (Ω) button in the editor's corner strip, inserting `sym.<name>` in math or after `#`, else `#sym.<name>`; codex's Apache-2.0 licence in `public/LICENSES/`. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/02-M4-T02.patch` (after 01), message `feat(editor): symbol data, sym completions and symbol picker [M4-T02]`.
- Files: scripts/{symbols.mjs,symbols.d.mts,symbols.test.ts}, src/app/editor/{symbols.json,symbol-insert.ts,symbol-insert.test.ts,completions.ts,completions.test.ts,editor.ts,editor.css}, src/app/dialogs/{symbols.ts,symbols.css}, public/LICENSES/codex-Apache-2.0.txt, tests/e2e/symbols.spec.ts, package.json; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (596 passed), lint ok, build ok, check:dist ok (initial JS 146.3 of 150 KB; the symbol data is a 7.5 KB lazy chunk, shared by completion and the picker); `BASE_PATH=/Mudrak/` e2e all five: 454 passed, 12 skipped, 0 failed; after a final rename, the symbols, autocomplete and history specs in chromium, firefox and webkit: 42 passed.
- Decisions: four `M4-T02` lines.
- Open / next: M4-T03 (outline). M4-T04 adds the palette command "Insert symbol…" (the editor opens the picker inside `createEditor`; expose it on `EditorApi` then). M4-T05's Help table needs a row for the Ω button only if it gets a shortcut.

## 2026-12-09 M4-T01 — Claude Code / Opus 5.5
- Done: autocomplete in the editor: project paths inside `image()`, `include`, `import`, `read()` and `bibliography()` (relative to the current file's folder, or from the root after `/`), `@preview` package specs (cached, and named in the project; also right after `#import "`), and six snippets (heading, figure, table, equation, import, show rule) for a word that starts its line. `sym.` completion is wired for M4-T02's data. The completion list and the lint tooltips now follow the light and dark themes. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m4/01-M4-T01.patch`, message `feat(editor): path, package and snippet autocomplete [M4-T01]`.
- Files: src/app/editor/{complete-context.ts,complete-context.test.ts,completions.ts,completions.test.ts,snippets.ts,editor.ts}, src/app/{main.ts,project-engine.ts,project-engine.test.ts}, tests/e2e/autocomplete.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (582 passed), lint ok, build ok, check:dist ok (initial JS 146.0 of 150 KB; the completion code is a 1.2 KB lazy chunk); `BASE_PATH=/Mudrak/` e2e all five: 436 passed, 12 skipped, 0 failed, before the last change (one read of the package list per 5 s); after it, the autocomplete, packages, editor and tabs specs in chromium, firefox and webkit: 60 passed.
- Decisions: eight lines (`M4 preflight`, `M4-T01`). **For the owner:** the table snippet uses `${1:2}`, not the card's `${2}` (CodeMirror reads a bare number as an empty field, giving `columns: ,`), and snippets show only for a word that starts its line, so "See the table" and Enter stays text.
- Earlier: the M3-CI entry's next steps are done. The owner committed, merged and pushed; CI run 48260007144 passed (421 passed, 12 skipped, none flaky) and deployed v0.3.0.
- Open / next: M4-T02 (symbols). `main.ts` is at 297 lines: move wiring out before adding to it (M4-T04's palette will need it). M4-T05's Help table needs CodeMirror's completion keys (Ctrl+Space; on macOS also Alt+` and Alt+I).

## 2026-12-09 M3-CI — Claude Code / Opus 5.5
- Done: the owner committed patches 01–29 (they went in through a SHA-1 git dir: this repo is SHA-256, see the patches README). M2 is merged into `main` and pushed with `v0.2.0`; M3 is committed on `m3-offline-packages`, tagged `v0.3.0` locally, not merged. The M2 merge's CI run failed on Linux, so its deploy was skipped and the site still serves M3-T01. Fixed: a middle-click on a tab no longer pastes into the editor on Linux; a first install is no longer offered as an update (a Firefox/WebKit event-order race, caught in a log); the dock's and the toast's buttons take theme colours; the Firefox engine-cache test checks the first second only; CI retries a failing test once (owner's choice). **Not committed.** Message `fix: Linux CI failures in the browser tests [M3-CI]`.
- Files: `playwright.config.ts`, `src/app/editor/tabs.ts`, `src/app/style.css`, `src/app/sw-register.ts`, `src/app/sw-register.test.ts`, `tests/e2e/engine-cache.spec.ts`, `tests/e2e/layout.spec.ts`, `tests/e2e/tabs.spec.ts`, `DECISIONS.md`, `handoff.md`.
- Checks: npm test (553 passed), lint ok, build ok, check:dist ok (initial JS 145.7 of 150 KB); `BASE_PATH=/Mudrak/ npm run test:e2e`, all five projects: 421 passed, 12 skipped, 0 failed.
- Decisions: six `M3-CI` lines in DECISIONS.md.
- Open / next: commit on `m3-offline-packages`, move the unpushed tag to that commit (`git tag -f v0.3.0`), merge into `main`, push, and watch the CI run (`gh run list`). The first-visit fix is proven by a unit test that replays Firefox's logged event order; browsers hit the race rarely (3 in 120 visits once, 0 in 220 later), so a flaky `toast-update` in CI would mean it isn't fixed. CI's "upload playwright-report" step finds nothing, because the config sets no HTML reporter, so a failed run leaves no report to download (worth a separate small fix). Then M4-T01.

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

## 2026-12-06 to 2026-12-08 M2 (summary, condensed 2026-12-09) — Claude Code / Opus 5.5
- Done: M2-T01 to M2-T15 and the M2-R review fixes, committed by the owner from patches 03–19 and released as `v0.2.0` on 2026-12-09: the project store, path rules, zip guard and zip worker, the import pipeline and its dialogs, the switcher, file tree and file actions, editor tabs and viewers, project export, five more templates, web locks, history and trash, storage durability. Details are in DECISIONS.md (the `M2-…` lines) and in git history.
- WebKit refuses Blobs in IndexedDB in a private window: the owner chose option 1 (bytes are stored where Blobs are refused and read back as Blobs, `src/storage/blobs.ts`). Packages, fonts and binary history are stored the same way.
- M2 Review focus and its tests: hostile import (`import.spec.ts` › `hostile import is safe` and `a dropped zip bomb is refused with its reason`, `plan.test.ts`, `zip-core.test.ts`); quota mid-import (`run.test.ts` › `import is atomic on quota error`); case-only rename (`idb-store.test.ts` › `renames by case only`); two tabs (`tabs-lock.spec.ts` › `second tab is read-only`); deleting the main file (`file-actions.spec.ts` › `deleting the main file asks for a new one`).
- Owner's manual checks (M2-T15): import a real Typst project folder in Safari and in Chrome; import a zip downloaded from typst.app.
- Owed: a cross-family review of M2 (index §2.5.1).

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
