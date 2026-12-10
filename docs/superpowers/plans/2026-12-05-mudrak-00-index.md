# Mudrak Implementation Plan: Index (start here)

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended where your tool can start sub-agents) or superpowers:executing-plans to carry out the milestone files task by task. Steps use checkbox (`- [ ]`) syntax for tracking. If your tool has no skills, follow AGENTS.md §4. Read `AGENTS.md` before this file.

**Goal:** Build Mudrak, a static, offline-first Typst editor at `https://ucorz.github.io/Mudrak/`, in six milestones (v0.1 to v1.0) that agents of mixed strength can carry out one small task at a time.

**Architecture:** Vanilla TypeScript and Vite, styled with gati-chitra's CSS. typst.ts compiles in a module worker. Projects live in IndexedDB, or in a local folder on Chromium. A custom service worker makes the app work offline. Google Drive sync is optional and runs entirely in the browser.

**Tech stack:** exact versions in §3.

**Spec:** `docs/superpowers/specs/2026-12-05-mudrak-design.md`. Every task card names the spec sections to read.

---

## 1. What's in the plan

| File | Milestone | Branch | Tag |
|---|---|---|---|
| `2026-12-05-mudrak-01-m1-foundation.md` | M1: foundation and engine | `m1-foundation` | `v0.1.0` |
| `2026-12-05-mudrak-02-m2-projects-import.md` | M2: projects, files and local import | `m2-projects-import` | `v0.2.0` |
| `2026-12-05-mudrak-03-m3-offline-packages.md` | M3: offline and packages | `m3-offline-packages` | `v0.3.0` |
| `2026-12-05-mudrak-04-m4-editor-folders.md` | M4: editor power and local folders | `m4-editor-folders` | `v0.4.0` |
| `2026-12-05-mudrak-05-m5-google-drive.md` | M5: Google Drive | `m5-google-drive` | `v0.5.0` |
| `2026-12-05-mudrak-06-m6-release.md` | M6: hardening and docs | `m6-release` | `v1.0.0` |

Each milestone file has a header, its own Review focus, and task cards. Spec items marked Could (the package browser, `@local` packages, system fonts, the Vim keymap, semantic highlighting, preview-to-source jumps, draw-a-symbol, the Google Picker, "Save project as template" and encrypted backups) are not in this plan.

**Every task card has these fields:**
- **Tier** (AGENTS.md §7) and **Depends on**.
- **Read:** the only sections you need.
- **Files** to create or change.
- **Interfaces:** the exact names, signatures and types other tasks rely on.
- **Steps:** a checkbox for each step. Tests always come before code.
- **Done when:** what must be true at the end.
- **Commit:** the exact message.

## 2. For the owner

### 2.1 One-time setup on the Mac

1. Install the basic tools, if you don't have them:
   - Apple's command-line tools, for git: `xcode-select --install`.
   - Node: install nvm (`brew install nvm`, or the script on github.com/nvm-sh/nvm). Then, inside the repo, `nvm install` (it reads `.nvmrc` once M1-T01 has added it) and `nvm use`.
2. Clone the repo and open it: `git clone https://github.com/ucorz/Mudrak.git` then `cd Mudrak`. Your clone is in OneDrive with "Always keep on this device" on, which works; use it from this Mac only (AGENTS.md §9.12).
3. Copy the kit into the repo root. It doesn't contain `README.md`, so your README stays as it is: `unzip -o ~/Downloads/mudrak-agent-kit.zip -d .`
4. Check that the kit landed at the root: `ls AGENTS.md CLAUDE.md GEMINI.md DECISIONS.md handoff.md docs/superpowers/plans`
5. Commit it to `main` and push:
   - `git add -A`
   - `git commit -m "docs: add Mudrak spec, plan and agent instructions"`
   - `git push origin main`
6. Install the skills for every tool you'll use. The commands are in `CLAUDE.md`, `GEMINI.md` and AGENTS.md §3.
7. Install the test browsers. Do this after M1-T01, once `package.json` exists, or let the first agent do it: `npx playwright install chromium firefox webkit`
8. On GitHub, in ucorz/Mudrak → Settings → Pages → Source, choose **GitHub Actions**. The first deploy happens when M1 is merged into `main`.
9. OneDrive and `node_modules`: Microsoft is changing OneDrive to stop syncing newly created `node_modules` folders, rolling out from 14 December 2026 and due to finish by mid-January 2027. A `node_modules` that already syncs keeps syncing. So after mid-January 2027, delete `node_modules` once and run `npm ci`; the new folder then stays on your Mac only.

### 2.2 Starting an agent

Open a terminal in the `Mudrak` folder and start your tool there (`claude`, `gemini`, `opencode`, `codex`, and so on). Then paste one of the prompts below. Run one agent per folder at a time; `.agent-lock` (AGENTS.md §1.4) catches mistakes.

### 2.3 Which model for which tier

| Tier | Typical models | Notes |
|---|---|---|
| 1 | Any: DeepSeek V4.1 Flash, Gemini Flash, Claude Haiku or Sonnet | Fully specified; follow the steps exactly. |
| 2 | Claude Sonnet, Gemini, DeepSeek Flash or Pro | One task per session on smaller models. |
| 3 | The strongest you have: Claude Opus, Gemini 4 Argon | A smaller model must write the scratch plan first and stop at the first surprise. |
| Review | A model from a different family than the one that wrote the code | Prompt 2.5.1 |

### 2.4 Prompts to start work (copy and paste)

**2.4.1 Run a whole milestone (strong models).** Replace the two values in angle brackets.
```
Read AGENTS.md fully, then follow its section 1 (start of session). Then read docs/superpowers/plans/2026-12-05-mudrak-00-index.md sections 3 to 6, and docs/superpowers/plans/<MILESTONE FILE>: its header, Review focus and every task card in order. Use the superpowers executing-plans skill (or subagent-driven-development if you can start sub-agents). Work on branch <BRANCH>. Follow the task loop in AGENTS.md section 2 for every task: brief first, tests first, verify before claiming done, one commit per task with the exact message. Stop after the milestone's release task and list the manual checks for me.
```

**2.4.2 Do exactly one task (any model).**
```
Read AGENTS.md fully and follow its section 1 to find the next open task. Read only that task's card in its milestone file, plus the sections its "Read" line names. Use superpowers: brainstorming only for what the card leaves open, then test-driven-development and verification-before-completion. Follow AGENTS.md section 2 step by step. Do this one task only. Commit it with the card's exact message, update handoff.md, delete .agent-lock, then stop and tell me what you did and which task is next.
```

**2.4.3 Resume after a crash, a restart or a context reset.**
```
Read AGENTS.md and handoff.md. Run git status and git log --oneline -20. If the working tree isn't clean, tell me exactly what is uncommitted and stop. Otherwise continue with the next open task (AGENTS.md section 1.6), following AGENTS.md section 2.
```

### 2.5 Prompts for review and fixes

**2.5.1 Cross-review (give it to a model from a different family).**
```
You are reviewing, not implementing. Read AGENTS.md, then section 9 (Review checklist) of docs/superpowers/plans/2026-12-05-mudrak-00-index.md. Review <TASK ID or MILESTONE> by reading `git diff main...<BRANCH>`, the matching task cards, and spec section 12 (security). Use the superpowers requesting-code-review skill. Run npm test, npm run lint, npm run build and npm run check:dist. Report your findings ranked by severity, each with file:line and a one-line fix, and say whether every "Done when" item is met. Don't change any code.
```

**2.5.2 Fix the review findings.**
```
Read AGENTS.md. Use the superpowers receiving-code-review skill on these findings: <PASTE FINDINGS>. Check each finding against the code before you act on it. Fix the confirmed ones with test-driven-development, and say briefly why you rejected any. Make one commit: "fix: address review of <TASK ID> [<TASK ID>-R]". Update handoff.md.
```

**2.5.3 A bug you found outside the plan.**
```
Read AGENTS.md. Bug: <WHAT YOU SAW, STEPS, SCREENSHOT>. Use superpowers systematic-debugging to find the root cause before changing code, then test-driven-development for the fix. Add one line to DECISIONS.md and an entry to handoff.md. Commit: "fix(<area>): <summary> [BUG-<YYYYMMDD>]".
```

### 2.6 After each milestone (the owner)

1. Read the release task's report and do the manual checks it lists.
2. Optionally run prompt 2.5.1 with a different model on the whole milestone.
3. Merge and push: `git switch main && git merge --no-ff <BRANCH> && git push origin main --tags`
4. Watch the deploy in the repo's Actions tab, then open `https://ucorz.github.io/Mudrak/`.

## 3. Global constraints (exact values; every task includes these)

**3.1 Dependency versions.** Pin them exactly (`.npmrc` has `save-exact=true`). Install each in the task named in the last column, never earlier.

| Package | Version | Kind | Added in |
|---|---|---|---|
| typescript | 7.0.2 | dev | M1-T01 |
| vite | 8.4.1 | dev | M1-T01 |
| vitest | 5.1.2 | dev | M1-T01 |
| @playwright/test | 1.65.2 | dev | M1-T01 |
| @axe-core/playwright | 4.14.1 | dev | M1-T01 |
| oxlint | 1.96.0 | dev | M1-T01 |
| @types/node | 26.6.6 | dev | M1-T01 |
| @fontsource/lato | 5.3.0 | runtime | M1-T03 |
| @myriaddreamin/typst.ts | 0.8.0-rc4 | runtime | M1-T05 |
| @myriaddreamin/typst-ts-web-compiler | 0.8.0-rc4 | runtime | M1-T05 |
| @myriaddreamin/typst-ts-renderer | 0.8.0-rc4 | runtime | M1-T05 |
| @codemirror/state | 6.7.6 | runtime | M1-T09 |
| @codemirror/view | 6.44.2 | runtime | M1-T09 |
| @codemirror/commands | 6.11.2 | runtime | M1-T09 |
| @codemirror/language | 6.13.1 | runtime | M1-T09 |
| @codemirror/lint | 6.9.8 | runtime | M1-T09 |
| @codemirror/search | 6.7.3 | runtime | M1-T09 |
| @codemirror/autocomplete | 6.20.4 | runtime | M1-T09 |
| codemirror-lang-typst | 0.6.0 | runtime | M1-T09 |
| idb | 8.0.4 | runtime | M1-T10 |
| fake-indexeddb | 6.2.9 | dev; runtime from M2-T14 (storage fallback) | M1-T10 |
| fflate | 0.8.3 | runtime | M2-T04 |
| @codemirror/merge | 6.13.0 | runtime | M2-T13 |
| @typstyle/typstyle-wasm-bundler | 0.15.3 | runtime | M4-T05 |
| @types/wicg-file-system-access | 2023.10.7 | dev | M4-T09 |

If a version can't be installed, take the nearest patch release of the same minor version and add a `DECISIONS.md` line. A different minor or major version is a stop condition (AGENTS.md §6.3).

**3.2 Names and paths**

| What | Value |
|---|---|
| Site and base path | `https://ucorz.github.io/Mudrak/`. `BASE_PATH` is `/Mudrak/` (case-sensitive). CI computes it from the repo name. |
| Local URLs | dev `http://localhost:5173`; preview and e2e `http://localhost:4173` + `BASE_PATH` |
| Internal slug | `mudrak`: IndexedDB `mudrak` (version 1), caches `mudrak-*`, localStorage `mudrak:v1:*`, locks and channel `mudrak:*` |
| Theme key | `StackColorScheme` (shared with gati-chitra's `theme-init.js`) |
| Engine | typst.ts `0.8.0-rc4`, Typst `0.15.1`, font assets tag `v0.15.1` |
| Reference app | `../gati-chitra-ref`, a clone of `https://github.com/U77w41/gati-chitra` outside the repo, never committed |
| Commit message | `<type>(<scope>): <summary> [<task-id>]`, copied exactly from the card |

**3.3 Budgets** (enforced by `scripts/check-dist.mjs` from M1-T12)

| Item | Limit (gzip) |
|---|---|
| Initial JS | ≤ 155 KB (150 KB until 2026-12-09, owner's decision) |
| Any lazy JS chunk | ≤ 80 KB |
| `engine.worker` JS chunk (WASM excluded) | ≤ 120 KB |
| CSS total | ≤ 30 KB |
| `sw.js` | ≤ 6 KB |
| Each WASM file | ≤ 110 % of the size recorded in `scripts/engine-sizes.json` |

**3.4 Browsers:** Playwright projects `chromium`, `firefox`, `webkit`, `mobile-chrome` (Pixel 7) and `mobile-safari` (iPhone 14), as in gati-chitra.

## 4. Shared contracts (who creates what)

Names and signatures here are binding. A card's Interfaces block repeats the parts it needs, with full signatures.

| Module | Main exports | Created | Extended |
|---|---|---|---|
| `src/core/constants.ts` | `BRAND ENGINE LIMITS TIMING HISTORY TRASH SYNC BACKUP TEXT_EXT IGNORED_NAMES IGNORED_PREFIX THEME_KEY SETTINGS_KEYS DB CACHE_PREFIX LOCKS CHANNEL LAYOUT PREVIEW PACKAGES FONT_FILES` | M1-T02 | — |
| `src/core/messages.ts` | `MSG` | M1-T02 | cards add keys, each with its exact text |
| `src/core/types.ts` | `ProjectId FileId SyncStatus Project FileEntry FolderEntry SyncRecord HistoryEntry PackageEntry FontEntry Diagnostic PageSize NewFile` | M1-T02 | — |
| `src/engine/protocol.ts` | `ToEngine FromEngine EngineFile PackageBlob RenderedPage EngineProgress` | M1-T02 | — |
| `src/core/escape.ts` | `escapeXml` | M1-T03 | — |
| `src/app/settings.ts` | `KeyValueStore safeStore getSetting setSetting getJsonSetting setJsonSetting` | M1-T03 | — |
| `src/app/message.ts` | `showMessage setMessageElement` | M1-T03 | — |
| `src/app/chrome.ts`, `scheme.ts` | `headerHtml mountChrome` · `SchemePref readPref writePref nextPref isDark applyScheme startSchemeWatcher` | M1-T03 | M3-T02 (Install shown), M4-T05 (Help shown) |
| `src/app/layout.ts`, `layout-math.ts`, `splitter.ts` | `mountLayout LayoutApi` · `clampExplorerWidth clampSplit parseLayout serializeLayout DEFAULT_LAYOUT` · `setupSplitter` | M1-T04 | — |
| `src/core/diagnostics.ts` | `parseRange normalizeDiagnostic` | M1-T07 | — |
| `src/engine/client.ts` | `createEngineClient EngineClient CompileResult` | M1-T07 | T08 `renderPages`; T11 `exportPdf`; M3-T05 `addPackage`; M3-T08 `restart EngineRestartedError` |
| `src/app/test-hook.ts` | `exposeTestHook` | M1-T07 | M3-T08 `e2eNumber`; M4-T09 `openFolderForTest` |
| `src/app/preview/*` | `mountPreview classifyHref installLinkGuard fitWidthZoom fitPageZoom nextZoom` | M1-T08 | M4-T07 (present, invert) |
| `src/engine/scheduler.ts` | `createCompileScheduler` | M1-T09 | — |
| `src/core/words.ts` | `countWords` | M1-T09 | — |
| `src/app/editor/editor.ts` | `createEditor EditorApi` | M1-T09 | M2-T09 (tabs); M4-T01, T05 |
| `src/core/hash.ts` | `sha256Hex` | M1-T10 | — |
| `src/storage/db.ts` | `openMudrakDb MudrakSchema` | M1-T10 | M2-T14 `openMudrakDbOrFallback` |
| `src/storage/project-store.ts` | `interface ProjectStore` | M1-T10 | M2-T01 (rest of the interface) |
| `src/storage/idb-store.ts` | `createIdbStore` | M1-T10 | M2-T01 |
| `src/app/download.ts` | `downloadBlob slugify` | M1-T11 | — |
| `src/app/frame-guard.ts` | `isFramed` | M1-T12 | — |
| `src/sw/sw-logic.ts` | `CacheLists CacheIds cacheNamesFor cachesToDelete classifyRequest RequestKind` | M1-T12 | M3-T01 `missingUrls SwMessage SwReply` |
| `scripts/cache-lists.ts` | `splitCacheLists listId` | M1-T12 | — |
| `src/storage/errors.ts` | `PathExistsError NotFoundError StorageFullError` | M2-T01 | — |
| `src/core/paths.ts` | `normalizePath checkPath isIgnoredPath stripCommonRoot findCaseDuplicates dirname basename extname joinPath` | M2-T02 | — |
| `src/import/*` | `classifyFile` · `checkZipEntries extractZip createZip` · `createZipClient` · `collectFromFiles collectFromDataTransfer collectFromZip planImport runImport detectMainFile` | M2-T03 to T05 | M3-T04 (`ZipClient.scanPackage`) |
| `src/app/explorer/project-switcher.ts` | `mountProjectSwitcher SwitcherAction` | M2-T06 | actions added in M2-T13, M2-T14, M3-T06 |
| `src/storage/locks.ts` | `acquireProjectLock createChannel ChannelMessage` | M2-T12 | M5-T06 (`acquireSyncLeader`, `sync-status` message) |
| `src/storage/history.ts` | `shouldSaveInterval saveVersion listVersions pruneHistory` | M2-T13 | — |
| `src/storage/usage.ts` | `requestPersistence estimateUsage mudrakShare` | M2-T14 | — |
| `src/core/manifest.ts` | `buildManifest TypstManifest` | M2-T11 | — |
| `src/core/offline-state.ts`, `src/app/busy.ts` | `offlineState offlineLabel` · `createBusyTracker` | M3-T02 | — |
| `src/core/packages-scan.ts` | `PackageSpec scanPackageSpecs parseSpec specKey specFromKey specString packageUrl` | M3-T03 | — |
| `src/core/tar.ts`, `src/core/package-closure.ts`, `src/storage/packages.ts` | `readTar normalizeTarPath isSafeTarPath` · `resolveClosure` · `createPackageCache fetchPackage PackageFetchError` | M3-T04 | — |
| `src/engine/registry.ts`, `src/app/packages-loop.ts` | `createCachedRegistry` · `createPackagesLoop` | M3-T05 | — |
| `src/app/dialogs/settings.ts` | `registerSettingsSection openSettings` | M3-T06 | sections from M3-T07, M4-T05, M5-T04, M5-T06, M5-T08 |
| `src/core/font-packs.ts`, `src/storage/fonts.ts` | `FONT_PACKS FONT_EXT fontKey` · `createFontStore` | M3-T07 | — |
| `src/engine/watchdog.ts`, `src/core/safe-mode.ts` | `createWatchdog shouldEvict` · `bootDecision` | M3-T08 | — |
| `src/storage/kv.ts`, `src/core/notices.ts` | `getKv setKv markSafeCopy getSafeCopy` · `isSafariUA shouldShowSafariNotice needsBackupReminder` | M3-T09 | — |
| `src/core/outline.ts`, `fuzzy.ts`, `search.ts`, `share.ts` | `extractHeadings resolveRelative includeTargets buildOutline` · `fuzzyScore` · `searchProject` · `encodeShare decodeShare readShareHash shareUrl ShareError` | M4-T03, T04, T08 | — |
| `src/app/commands.ts` | `registerCommand listCommands` | M4-T04 | each later M4 task |
| `src/app/dialogs/conflicts.ts` | `openConflictDialog ConflictItem ConflictChoice` | M4-T09 | M5-T07 (image thumbnails) |
| `src/storage/folder-scan.ts`, `folder-store.ts`, `store-router.ts` | `diffScan externalChangeAction` · `createFolderStore` · `createStoreRouter` | M4-T09 | — |
| `src/sync/*` | `decide` · `createDriveClient DriveAuthError` · `createTokenManager` · `ensureLayout ensureProjectFolder ensureFolderPath writeManifest readManifest` · `createSyncEngine` · `driveCopyName resolveConflict` · `createBackups` · `listRemoteProjects downloadProject` | M5 | — |
| `src/storage/sync-records.ts` | `createSyncRecordStore` | M5-T06 | — |

## 5. Test ids (`data-testid`, for every e2e test)

| Area | Ids |
|---|---|
| Shell | `site-header` `theme-switch` `card-explorer` `card-editor` `card-preview` `splitter-left` `splitter-right` `phone-tab-files` `phone-tab-editor` `phone-tab-preview` |
| Explorer | `project-switcher` `explorer-mode-files` `explorer-mode-outline` `explorer-mode-sync` `btn-new-file` `btn-new-folder` `btn-import` `menu-import-files` `menu-import-folder` `menu-import-zip` `menu-open-folder` `btn-templates` `file-tree` `tree-item` (with `data-path`) |
| Editor | `editor-tabs` `editor-tab` (with `data-path`) `editor` `btn-format` `wrap-toggle` `diagnostics-summary` `diagnostics-list` `diagnostic-item` `image-viewer` `binary-info` |
| Status bar | `status-bar` `status-cursor` `status-words` `status-typst` `status-compile` `status-save` `status-offline` |
| Preview | `preview` `page` (with `data-index`) `btn-prev-page` `btn-next-page` `page-indicator` `btn-fit-width` `btn-fit-page` `btn-present` `btn-invert` `btn-zoom-in` `btn-zoom-out` `zoom-level` `preview-error-badge` `engine-progress` |
| Dock | `dock` `dock-toggle` `dock-message` `sync-pill` `btn-backup` `btn-share` `btn-export` |
| Dialogs | `dialog-export` `dialog-templates` `dialog-help` `dialog-settings` `dialog-import-report` `dialog-name-conflict` `dialog-conflicts` `dialog-backups` `dialog-storage` `dialog-palette` `dialog-symbols` `dialog-history` `dialog-trash` `dialog-fonts` |
| Export | `export-pdf` `export-zip` `export-file` `export-png` `export-svg` |
| Banners and toasts | `banner-other-tab` `banner-safari` `banner-framed` `banner-storage` `banner-safe-mode` `toast-update` |

The e2e test hook: with `?e2e=1` in the URL, `src/app/test-hook.ts` sets `window.__mudrak = { engine, store }` (M1-T07 and M1-T10; M4-T09 adds `openFolderForTest`). URL parameters such as `compileTimeoutMs` are read only in that mode (M3-T08). Nothing else changes in that mode.

## 6. Fixtures

| Path | Content | Made in |
|---|---|---|
| `public/templates/` | Built-in templates and `index.json` | M1-T10, M2-T10 |
| `tests/fixtures/diagnostics.json` | Real `DiagnosticMessage` samples from the engine | M1-T07 |
| `tests/fixtures/docs/long.typ` | A 60-page document | M1-T08 |
| `tests/fixtures/docs/links.typ` | `javascript:`, https and internal links | M1-T08 |
| `tests/fixtures/docs/runaway.typ` | A document that never finishes compiling | M3-T08 |
| `tests/fixtures/docs/ten-pages.typ` | A ten-page document for timing tests | M6-T05 |
| `tests/fixtures/projects/multi-file/` | `main.typ`, `chapters/intro.typ`, `lib/util.typ`, `images/fig.svg`, `images/photo.png`, `refs.bib` | M2-T05 |
| `tests/fixtures/packages/hello/` + `preview-hello-0.1.0.tar.gz` | A tiny valid Typst package, and its tarball built by `scripts/make-fixture-package.mjs` | M3-T04 |
| `tests/support/hostile.ts` | Builds a zip bomb, `../` paths, 10,000 tiny files and case duplicates in memory | M2-T05 |
| `tests/support/fake-drive.ts`, `fake-gis.ts` | An in-memory Google Drive and a stub Google sign-in | M5-T03 |
| `tests/support/csp.ts` | A Playwright fixture that fails a test on any CSP violation | M1-T12 |

## 7. Task table

Find the next task with AGENTS.md §1.6.

| ID | Task | Tier | Depends on | Commit message |
|---|---|---|---|---|
| M1-T01 | Bootstrap the repository | 1 | — | `chore: bootstrap Mudrak repository [M1-T01]` |
| M1-T02 | Core contracts | 1 | T01 | `feat(core): constants, messages, types and engine protocol [M1-T02]` |
| M1-T03 | Header, tokens and theme | 1 | T02 | `feat(app): port gati-chitra header, tokens and theme [M1-T03]` |
| M1-T04 | Studio layout | 2 | T03 | `feat(app): three-card studio layout with splitters and phone tabs [M1-T04]` |
| M1-T05 | Engine API notes | 1 | T01 | `docs(engine): verify typst.ts API notes and record engine sizes [M1-T05]` |
| M1-T06 | Default fonts | 2 | T05 | `feat(fonts): vendor Typst default fonts with manifest and licences [M1-T06]` |
| M1-T07 | Engine worker: compile, diagnostics, page sizes | 3 | T02 T05 T06 | `feat(engine): typst.ts worker with compile, diagnostics and page sizes [M1-T07]` |
| M1-T08 | Preview | 3 | T04 T07 | `feat(preview): virtualized SVG pages with zoom and link guard [M1-T08]` |
| M1-T09 | Editor and compile loop | 2 | T04 T07 | `feat(editor): CodeMirror Typst editor with debounced compile and diagnostics [M1-T09]` |
| M1-T10 | Project storage and first run | 2 | T08 T09 | `feat(storage): IndexedDB project store and first-run template [M1-T10]` |
| M1-T11 | PDF export | 1 | T10 | `feat(export): PDF export from the worker [M1-T11]` |
| M1-T12 | Hardening and CI | 2 | T11 | `build: CSP, dist checks, shell service worker and deploy workflow [M1-T12]` |
| M1-T13 | M1 release | 2 | all M1 | `release: v0.1.0 foundation and engine [M1-T13]` |
| M2-T01 | Full project store | 2 | M1 | `feat(storage): folders, rename, duplicate and trash in the project store [M2-T01]` |
| M2-T02 | Path rules | 1 | M1 | `feat(core): path rules for imports [M2-T02]` |
| M2-T03 | Text or binary | 1 | T02 | `feat(import): text and binary classification [M2-T03]` |
| M2-T04 | Zip guard and zip worker | 2 | T02 | `feat(import): zip guard and zip worker [M2-T04]` |
| M2-T05 | Import pipeline | 3 | T01 T02 T03 T04 | `feat(import): import pipeline with atomic writes and report [M2-T05]` |
| M2-T06 | File tree | 2 | T01 | `feat(explorer): project switcher and accessible file tree [M2-T06]` |
| M2-T07 | File actions | 2 | T06 | `feat(explorer): file and folder actions [M2-T07]` |
| M2-T08 | Import UI | 2 | T05 T07 | `feat(import): import menu, drag and drop, paste and report dialog [M2-T08]` |
| M2-T09 | Editor tabs | 2 | T06 | `feat(editor): tabs with per-file undo and binary viewers [M2-T09]` |
| M2-T10 | Templates | 2 | T06 | `feat(templates): five more templates and the templates dialog [M2-T10]` |
| M2-T11 | Project export | 1 | T04 | `feat(export): project zip and current-file export [M2-T11]` |
| M2-T12 | One editing tab per project | 2 | T01 | `feat(storage): one editing tab per project with web locks [M2-T12]` |
| M2-T13 | History and trash | 2 | T01 T09 | `feat(history): local history with diff and trash dialog [M2-T13]` |
| M2-T14 | Storage durability | 1 | T01 | `feat(storage): persistent storage request and storage dialog [M2-T14]` |
| M2-T15 | M2 release | 2 | all M2 | `release: v0.2.0 projects, files and local import [M2-T15]` |
| M3-T01 | Service worker caches | 3 | M2 | `feat(sw): shell, engine and font caches with warm offline [M3-T01]` |
| M3-T02 | Install, update and offline status | 2 | T01 | `feat(app): install prompt, update prompt and offline indicator [M3-T02]` |
| M3-T03 | Package scanner | 1 | M2 | `feat(core): package import scanner [M3-T03]` |
| M3-T04 | Package cache | 2 | T03 | `feat(packages): package cache and fetcher [M3-T04]` |
| M3-T05 | Package registry | 3 | T04 | `feat(engine): cached package registry with fetch-and-recompile loop [M3-T05]` |
| M3-T06 | Prefetch, badge and settings | 2 | T05 | `feat(packages): prefetch on import and offline-ready badge [M3-T06]` |
| M3-T07 | Fonts | 2 | T05 | `feat(fonts): project fonts and optional font packs [M3-T07]` |
| M3-T08 | Watchdog and safe mode | 2 | M2 | `feat(engine): compile watchdog, auto-compile pause and safe mode [M3-T08]` |
| M3-T09 | Notices | 1 | M2 | `feat(app): Safari storage notice and backup reminder [M3-T09]` |
| M3-T10 | M3 release | 2 | all M3 | `release: v0.3.0 offline and packages [M3-T10]` |
| M4-T01 | Autocomplete and snippets | 2 | M3 | `feat(editor): path, package and snippet autocomplete [M4-T01]` |
| M4-T02 | Symbols | 2 | T01 | `feat(editor): symbol data, sym completions and symbol picker [M4-T02]` |
| M4-T03 | Outline | 2 | M3 | `feat(explorer): outline from headings across includes [M4-T03]` |
| M4-T04 | Palette, quick open and find in project | 2 | M3 | `feat(app): command palette, quick open and find in project [M4-T04]` |
| M4-T05 | Formatter, editor settings, shortcuts and Help | 2 | M3 | `feat(editor): formatter, spellcheck toggle and emphasis shortcuts [M4-T05]` |
| M4-T06 | PNG and SVG export | 2 | M3 | `feat(export): PNG and SVG page export [M4-T06]` |
| M4-T07 | Present mode and inverted pages | 1 | M3 | `feat(preview): present mode and inverted pages [M4-T07]` |
| M4-T08 | Share links | 2 | M3 | `feat(share): share links for single-file documents [M4-T08]` |
| M4-T09 | Live local folders | 3 | M3 | `feat(storage): live local folder projects [M4-T09]` |
| M4-T10 | OS file handlers | 1 | M3 | `feat(app): open .typ and .zip files from the OS [M4-T10]` |
| M4-T11 | M4 release | 2 | all M4 | `release: v0.4.0 editor power and local folders [M4-T11]` |
| M5-T01 | Decision table | 1 | M4 | `feat(sync): three-way decision table [M5-T01]` |
| M5-T02 | Drive client | 2 | M4 | `feat(sync): Drive REST client with retries [M5-T02]` |
| M5-T03 | Fake Drive and fake sign-in | 2 | T02 | `test(sync): fake Drive and fake Google sign-in [M5-T03]` |
| M5-T04 | Sign-in and settings | 2 | T03 | `feat(sync): Google sign-in, token manager and settings [M5-T04]` |
| M5-T05 | Drive layout | 2 | T02 T03 | `feat(sync): Drive folder layout and project manifest [M5-T05]` |
| M5-T06 | Sync engine | 3 | T01 T04 T05 | `feat(sync): sync engine with status and triggers [M5-T06]` |
| M5-T07 | Conflicts | 2 | T06 | `feat(sync): conflict dialog and resolutions [M5-T07]` |
| M5-T08 | Backups | 2 | T05 | `feat(sync): snapshot backups with restore and retention [M5-T08]` |
| M5-T09 | Projects on a new device | 1 | T06 | `feat(sync): download Drive projects on a new device [M5-T09]` |
| M5-T10 | M5 release | 2 | all M5 | `release: v0.5.0 Google Drive [M5-T10]` |
| M6-T01 | Site pages and metadata | 1 | M5 | `feat(site): about and privacy pages, metadata and social image [M6-T01]` |
| M6-T02 | Security policy, privacy and notices | 2 | M5 | `docs: security policy and third-party notices [M6-T02]` |
| M6-T03 | README | 1 | T01 T02 | `docs: README with setup, Google Cloud and deploy guides [M6-T03]` |
| M6-T04 | Accessibility pass | 2 | M5 | `test(a11y): accessibility pass [M6-T04]` |
| M6-T05 | Performance pass | 2 | M5 | `perf: performance pass against budgets [M6-T05]` |
| M6-T06 | Landing page files | 1 | M5 | `feat(landing): ucorz landing page files [M6-T06]` |
| M6-T07 | v1.0 release | 2 | all M6 | `release: v1.0.0 [M6-T07]` |

"T01" in the Depends column means the same milestone's T01; "M1" means all of M1.

## 8. Parallel lanes (optional; owner's choice; AGENTS.md §8)

Tasks in the same cell may run at the same time in separate worktrees. Everything else runs in table order.

| Milestone | Lanes |
|---|---|
| M1 | after T02: (T03 → T04) alongside (T05 → T06) |
| M2 | after M1: T01, T02, T12, T14 in parallel; then T03 alongside T04 |
| M3 | T03 → T04 → T05 alongside T01 → T02; T08 and T09 alongside both |
| M4 | T03, T04, T05, T06, T07, T08, T10 in parallel; T09 alone; T01 → T02 |
| M5 | T01 alongside T02 → T03 |
| M6 | T01, T02, T04, T05, T06 in parallel |

## 9. Review checklist (for the reviewing model)

1. **Matches the card:** only the listed files changed; exported names and signatures equal the Interfaces block; the tests the card names exist and assert the card's values.
2. **Tests are real:** each new test would fail without the change, and none was weakened or skipped.
3. **Security (spec §12):**
   - SVG is inserted into the DOM only from the worker's `renderPages`, and never from user files.
   - No new network origin; no `eval` or `new Function` in page code.
   - No navigation to `blob:` or `data:` URLs.
   - Links go through `installLinkGuard`.
   - Google tokens never reach storage or logs.
4. **Rules:** layer rules respected; no `any`; files under 300 lines; no TODO/FIXME; exact versions.
5. **Budgets:** `npm run check:dist` passes and no budget was raised without a DECISIONS line.
6. **Errors:** every user-facing error uses a `MSG` key; no empty `catch`.
7. **Accessibility:** new controls have test ids and labels, and are reachable by keyboard.
8. **Records:** `DECISIONS.md` and `handoff.md` are updated.
