# Mudrak M1 (v0.1): Foundation and Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax. Without skills, follow AGENTS.md §4. Read `AGENTS.md` and the index first.

**Goal:** A deployable studio shell that compiles the Academic Paper template with Typst 0.15 in a worker, shows a live SVG preview and exports PDF. It ships with a CSP, base-path checks, size budgets and CI.

**Architecture:** Vanilla TypeScript on Vite, styled with gati-chitra's CSS. The typst.ts compiler and renderer run in one module worker; the page talks to it through `EngineClient`. One local project lives in IndexedDB.

**Tech stack:** index §3.1 (rows added in M1).

**Spec:** `docs/superpowers/specs/2026-12-05-mudrak-design.md` §3, §5, §6, §10, §12, §13, §14, §15.

**Branch:** `m1-foundation`. **Tag at the end:** `v0.1.0`.

## Global constraints

Index §3 applies to every task. M1 adds two rules:
- typst.ts is imported only by `src/engine/engine.worker.ts` and the `src/engine/` modules it imports (`compiler.ts`, `renderer.ts`, `fonts.ts`). `src/engine/client.ts` and everything under `src/app/` use `import type` only.
- The page inserts SVG markup only from the worker's `renderPages` reply.

## Review focus

1. **Subpath:** everything loads under `BASE_PATH=/Mudrak/`. M1-T13 runs the whole suite that way.
2. **CSP:** no violations in any e2e test (fixture from M1-T12).
3. **Typing while the engine downloads:** the editor works before the engine is ready (M1-T09 test `types while engine loads`).
4. **Hostile link in a document:** a `javascript:` link never runs (M1-T08 test `blocks javascript links`).
5. **Long document:** at most 12 pages are rendered at once (M1-T08 test `keeps at most 12 pages rendered`).

---

### M1-T01: Bootstrap the repository

**Tier:** 1 · **Depends on:** none · **Read:** AGENTS.md §5, §8, §9; index §3

**Files:**
- Create: `package.json`, `package-lock.json` (generated), `.npmrc`, `.nvmrc`, `LICENSE`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `index.html`, `src/vite-env.d.ts`, `src/app/main.ts`, `src/repo.test.ts`, `tests/e2e/smoke.spec.ts`, `scripts/check-dist.mjs`, `.env`, `.env.example`
- Keep as they are: `README.md` and every kit file.

**Interfaces:** npm scripts `dev`, `build`, `preview`, `test`, `test:e2e`, `lint`, `check:dist`; the build-time constant `__APP_VERSION__` (the `package.json` version).

**Steps:**
- [x] Brief (AGENTS.md §2.2). Then create the branch: `git switch -c m1-foundation main`.
- [x] Clone the reference app outside the repo (never commit it): `git clone --depth 1 https://github.com/U77w41/gati-chitra.git ../gati-chitra-ref`
- [x] Write `.npmrc` with exactly two lines, `save-exact=true` and `ignore-scripts=true`. Copy `.nvmrc` and `LICENSE` from `../gati-chitra-ref/` unchanged (the owner's usual licence).
- [x] Create `package.json` with exactly this content. Don't run `npm init`; the installs below add the dependency blocks.
  ```json
  {
    "name": "mudrak",
    "version": "0.0.0",
    "private": true,
    "type": "module",
    "engines": { "node": ">=22" },
    "scripts": {
      "dev": "vite",
      "build": "tsc --noEmit && vite build",
      "preview": "vite preview",
      "test": "vitest run",
      "test:e2e": "playwright test",
      "lint": "oxlint --deny-warnings -D no-explicit-any -D no-unused-vars src scripts tests",
      "check:dist": "node scripts/check-dist.mjs"
    }
  }
  ```
  M1-T07 adds the worker type check to `build`, and M1-T12 the service-worker one, when those files first exist (`tsc` fails on a config whose `include` matches nothing).
- [x] Install the dev tools: `npm install -D typescript@7.0.2 vite@8.4.1 vitest@5.1.2 @playwright/test@1.65.2 @axe-core/playwright@4.14.1 oxlint@1.96.0 @types/node@26.6.6`
- [x] `tsconfig.json`: copy gati-chitra's (it includes `src`, `tests`, `scripts` and both config files, with `types: ["node"]`), and set `"exclude": ["src/sw", "src/**/*.worker.ts"]`.
- [x] `vite.config.ts`, adapted from gati-chitra's (`defineConfig` from `vitest/config`), with no plugins yet (M1-T12 adds them):
  ```ts
  import fs from 'node:fs';
  import { defineConfig } from 'vitest/config';

  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };

  export default defineConfig({
    base: process.env.BASE_PATH ?? '/',
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    build: { target: 'es2022', modulePreload: false },
    worker: { format: 'es' },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
  });
  ```
- [x] `src/vite-env.d.ts`: `/// <reference types="vite/client" />` and `declare const __APP_VERSION__: string;`
- [x] `playwright.config.ts`: copy gati-chitra's (five projects; the mobile projects run only `mobile.spec.ts`; the macOS home-folder fix at the top). Change the web server command to `npm run build && npm run preview -- --port 4173 --strictPort`.
- [x] `index.html`: `<!doctype html>`, `<html lang="en" data-scheme="light">`, a head with `<meta charset="utf-8">`, the viewport meta and `<title>Mudrak</title>`. The body holds `<header id="site-header" data-testid="site-header"></header>`, `<main id="app"></main>` and `<script type="module" src="/src/app/main.ts"></script>`.
- [x] `src/app/main.ts`: `document.documentElement.dataset.app = 'mudrak';`
- [x] `scripts/check-dist.mjs`, first version: exit code 1 unless `dist/index.html` exists and contains `<title>Mudrak</title>`. M1-T12 extends it.
- [x] `.env` and `.env.example` hold the same three lines: `VITE_SITE_URL=https://ucorz.github.io/Mudrak/`, `VITE_SOURCE_URL=https://github.com/ucorz/Mudrak` and `VITE_GOOGLE_CLIENT_ID=`. In `.env.example`, add a comment line saying the Client ID is public and that secrets never go in these files.
- [x] Write `src/repo.test.ts` (port gati-chitra's `src/repo.test.ts`) with these tests:
  - `kit files exist`: AGENTS.md, CLAUDE.md, GEMINI.md, DECISIONS.md, handoff.md, README.md, LICENSE, the spec, the index, the six milestone files and `docs/notes/typst-ts-api.md`.
  - `AGENTS.md names the skills and the plan`: it contains `superpowers`, `humanizer`, `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `requesting-code-review`, `npx skills add blader/humanizer` and `2026-12-05-mudrak-00-index.md`.
  - `CLAUDE.md imports AGENTS.md`: it contains `@AGENTS.md` and `/plugin install superpowers@claude-plugins-official`.
  - `GEMINI.md imports AGENTS.md`: it contains `@./AGENTS.md` and `gemini extensions install https://github.com/obra/superpowers`.
  - `gitignore keeps local files out`: the lines include `node_modules/`, `dist/`, `playwright-report/`, `test-results/`, `.env.local`, `.DS_Store`, `.worktrees/`, `.agent-lock` and `docs/superpowers/plans/scratch/`. They do not include `.env`, `docs/`, `public/` or `README.md`.
  - `package.json is exact`: `name` is `mudrak`; `engines.node` is `>=22`; every dependency and devDependency version matches `/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/`.
  - `npm settings`: `.npmrc` contains `save-exact=true` and `ignore-scripts=true`; `.nvmrc` is digits only.
  - `source files are short`: every `.ts` file under `src/` has fewer than 300 lines.
  - `no TODO or FIXME`: no file under `src/` other than `src/repo.test.ts` contains `TODO` or `FIXME`.
  - `README keeps the owner's lines`: the first line of `README.md` is `# Mudrak`.
- [x] `tests/e2e/smoke.spec.ts`, test `loads the app`: open `./`, expect the title `Mudrak` and `html[data-app="mudrak"]`.
- [x] Run `npm test`. Fix the files until every repo test passes. Don't change the tests to fit.
- [x] `npx playwright install chromium firefox webkit` (first time on the machine).
- [x] Checks: `npm run lint && npm test && npm run build && npm run check:dist && npm run test:e2e -- --project=chromium`
- [x] Record (AGENTS.md §2.8), then commit: `chore: bootstrap Mudrak repository [M1-T01]`

**Done when:** all five commands pass; `git diff main -- README.md` is empty; `git status` is clean after the commit.

---

### M1-T02: Core contracts

**Tier:** 1 · **Depends on:** M1-T01 · **Read:** spec §5 (worker protocol), §14, §15; index §4

**Files:**
- Create: `src/core/constants.ts`, `src/core/messages.ts`, `src/core/types.ts`, `src/engine/protocol.ts`, `src/core/constants.test.ts`, `src/core/messages.test.ts`

**Interfaces:** exactly the exports listed for these four modules in index §4.

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `constants.test.ts`:
    - `LIMITS.maxFileBytes` is `52428800`;
    - `TIMING.compileTimeoutMs` is `20000`;
    - `ENGINE` equals `{ tsVersion: '0.8.0-rc4', typstVersion: '0.15.1', assetsTag: 'v0.15.1' }`;
    - `FONT_FILES.length` is `17`;
    - `CACHE_PREFIX` is `'mudrak-'`;
    - `BRAND.siteUrl` is `'https://ucorz.github.io/Mudrak/'`;
    - every `SETTINGS_KEYS` value starts with `'mudrak:v1:'`;
    - `PREVIEW.zoomSteps` is sorted ascending and includes `1`.
  - `messages.test.ts`:
    - `MSG.engineLoading(4.1, 10.9)` is `'Loading Typst engine… 4.1 / 10.9 MB'`;
    - `MSG.packageMissing('@preview/cetz:0.4.2')` is `"@preview/cetz:0.4.2 isn't downloaded yet. Connect to the internet once to fetch it."`;
    - every string in `MSG` is non-empty and contains neither `Typst Studio` nor `TODO`;
    - `Object.keys(MSG.sync)` equals the eight `SyncStatus` values.
- [x] Run `npx vitest run src/core` and check they fail because the modules are missing.
- [x] Create `src/core/constants.ts` with exactly this content:
  ```ts
  const MiB = 1024 * 1024;
  export const BRAND = {
    name: 'Mudrak',
    slug: 'mudrak',
    tagline: "An online Typst editor that's easy to use. No installation.",
    siteUrl: 'https://ucorz.github.io/Mudrak/',
    sourceUrl: 'https://github.com/ucorz/Mudrak',
    hireUrl: 'https://u77w41.github.io/resume/',
    supportUrl: 'https://u77w41.github.io/support-my-work/',
    tools: [
      { id: 'gati-chitra', name: 'Gati-chitra', description: 'Draw, drag and animate Mermaid flowcharts, then save them as PNG, SVG, GIF or video.', url: 'https://u77w41.github.io/gati-chitra/' },
      { id: 'diff', name: 'Diff Checker', description: 'Fast, browser-based diff tool for text files, source code, and Jupyter notebooks.', url: 'https://u77w41.github.io/diff-checker/' },
      { id: 'anurup', name: 'ANURUP', description: 'Privacy-first photo & PDF tools for online forms', url: 'https://u77w41.github.io/anurup/' },
    ],
  } as const;
  export const ENGINE = { tsVersion: '0.8.0-rc4', typstVersion: '0.15.1', assetsTag: 'v0.15.1' } as const;
  export const LIMITS = {
    maxFileBytes: 50 * MiB, maxEditableTextBytes: 5 * MiB, maxProjectBytes: 500 * MiB, maxFilesPerProject: 5000,
    maxPathChars: 240, maxPathDepth: 32, maxNameChars: 120,
    zipMaxEntries: 5000, zipMaxTotalBytes: 500 * MiB, zipMaxRatio: 200, zipRatioMinBytes: 1 * MiB,
    textSniffMaxBytes: 1 * MiB,
    packageMaxBytes: 30 * MiB, packagesPerProject: 50, packageBytesPerProject: 200 * MiB,
    shareMaxChars: 32000, shareMaxBytes: 1 * MiB,
  } as const;
  export const TIMING = { autosaveMs: 400, compileDebounceMs: 300, compileTimeoutMs: 20000, autoCompilePauseAfterKills: 3, navigationTimeoutMs: 3000, folderPollMs: 5000, safeModeResetMs: 10000 } as const;
  export const HISTORY = { minIntervalMs: 120000, maxPerFile: 50, maxAgeDays: 30 } as const;
  export const TRASH = { maxAgeDays: 30 } as const;
  export const SYNC = { autoSyncDelayMs: 5000, focusResyncMs: 60000, resumableThresholdBytes: 5 * MiB, retryAttempts: 6, retryBaseMs: 1000, retryMaxMs: 32000, tokenMarginS: 120 } as const;
  export const BACKUP = { retention: 20 } as const;
  export const TEXT_EXT = ['typ', 'bib', 'yml', 'yaml', 'csl', 'json', 'toml', 'csv', 'tsv', 'txt', 'md', 'xml', 'svg', 'tex', 'lua'] as const;
  export const IGNORED_NAMES = ['.git', 'node_modules', '__MACOSX', '.DS_Store', 'Thumbs.db', 'desktop.ini'] as const;
  export const IGNORED_PREFIX = '._';
  export const THEME_KEY = 'StackColorScheme';
  export const SETTINGS_KEYS = {
    layout: 'mudrak:v1:layout', dock: 'mudrak:v1:dock', wrap: 'mudrak:v1:wrap', zoom: 'mudrak:v1:zoom', invert: 'mudrak:v1:invert',
    spellcheck: 'mudrak:v1:spellcheck', fontSize: 'mudrak:v1:fontSize', currentProject: 'mudrak:v1:currentProject',
    autoPackages: 'mudrak:v1:autoPackages', autoSync: 'mudrak:v1:autoSync', googleClientId: 'mudrak:v1:googleClientId',
    driveOptIn: 'mudrak:v1:driveOptIn', bootCount: 'mudrak:v1:bootCount', safariNoticeAt: 'mudrak:v1:safariNoticeAt',
    backupRetentionConfirmed: 'mudrak:v1:backupRetentionConfirmed',
  } as const;
  export const DB = { name: 'mudrak', version: 1 } as const;
  export const CACHE_PREFIX = 'mudrak-';
  export const LOCKS = { projectPrefix: 'mudrak:project:', sync: 'mudrak:sync' } as const;
  export const CHANNEL = 'mudrak';
  export const LAYOUT = { explorerDefault: 248, explorerMin: 180, explorerMax: 420, splitDefault: 0.55, splitMin: 0.2, splitMax: 0.8, splitterStepPx: 16, phoneMaxWidth: 767 } as const;
  export const PREVIEW = { maxRenderedPages: 12, zoomSteps: [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4], pxPerPt: 96 / 72 } as const;
  export const PACKAGES = { registry: 'https://packages.typst.org/preview/', index: 'https://packages.typst.org/preview/index.json' } as const;
  export const FONT_FILES = [
    'LibertinusSerif-Regular.otf', 'LibertinusSerif-Bold.otf', 'LibertinusSerif-Italic.otf', 'LibertinusSerif-BoldItalic.otf',
    'LibertinusSerif-Semibold.otf', 'LibertinusSerif-SemiboldItalic.otf',
    'NewCM10-Regular.otf', 'NewCM10-Bold.otf', 'NewCM10-Italic.otf', 'NewCM10-BoldItalic.otf',
    'NewCMMath-Regular.otf', 'NewCMMath-Book.otf', 'NewCMMath-Bold.otf',
    'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf', 'DejaVuSansMono-Oblique.ttf', 'DejaVuSansMono-BoldOblique.ttf',
  ] as const;
  ```
- [x] Create `src/core/messages.ts` exporting `MSG`. Copy every key and text from spec §14's message table. Templated messages are functions, and `engineLoading` formats both numbers with `toFixed(1)`. Add these keys:
  - `engineFailed: 'The Typst engine failed to start. Reload the page to try again.'`
  - `packageDownloading: (spec: string) => \`Downloading ${spec}…\``
  - `clientIdInvalid: "That doesn't look like a Google OAuth Client ID."`
  - `mainFileDeleted: 'The main file was deleted. Choose a new main file in the Explorer.'`
  - `sync`, a record from each `SyncStatus` to its label: `Not connected`, `Synced`, `Syncing…`, `Changes not synced`, `Offline`, `Conflict`, `Reconnect needed`, `Sync error`.
- [x] Create `src/core/types.ts`. Copy spec §15's code block exactly (it already includes `Diagnostic`, `PageSize` and `NewFile`; check them against this list):
  - `export interface Diagnostic { path: string; package?: string; severity: 'error' | 'warning'; message: string; line: number; col: number; endLine: number; endCol: number }` (1-based lines and columns);
  - `export interface PageSize { width: number; height: number }` (points);
  - `export interface NewFile { path: string; text?: string; blob?: Blob; id?: FileId }` (a given `id` is kept; M5 uses it to keep Drive identities).
- [x] Create `src/engine/protocol.ts`. Copy every type in spec §5's protocol block, each exported: `ToEngine`, `FromEngine`, `EngineFile`, `PackageBlob`, `RenderedPage` (`{ index: number; svg: string }`) and `EngineProgress` (`{ phase: 'engine' | 'fonts'; loaded: number; total: number }`). Import `Diagnostic` and `PageSize` from `../core/types`.
- [x] Run the tests and see them pass. Checks: `npm run lint && npm test && npm run build`.
- [x] Record, then commit: `feat(core): constants, messages, types and engine protocol [M1-T02]`

**Done when:** the tests pass; `src/core/*` and `src/engine/protocol.ts` import nothing outside `src/core` and `src/engine`.

---

### M1-T03: Header, tokens and theme

**Tier:** 1 · **Depends on:** M1-T02 · **Read:** spec §10 (tokens, header, branding assets); index §5

**Files:**
- Create (ports from `../gati-chitra-ref`, adapted as the steps say): `src/app/tokens.css`, `src/app/chrome.css`, `src/app/style.css`, `src/app/icons.ts`, `src/app/message.ts`, `src/app/scheme.ts`, `src/app/scheme.test.ts`, `src/app/chrome.ts`, `src/app/chrome.test.ts`, `public/theme-init.js`
- Create (new): `src/app/settings.ts`, `src/app/settings.test.ts`, `src/core/escape.ts`, `src/core/escape.test.ts`, `public/brand/ucorz.svg`, `tests/e2e/chrome.spec.ts`
- Modify: `index.html`, `src/app/main.ts`, `package.json` (add `@fontsource/lato@5.3.0`)

**Interfaces:**
```ts
// src/app/settings.ts (scheme.ts and later tasks use it)
export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem?(key: string): void }
export function safeStore(): KeyValueStore | null;            // localStorage after a write probe, else null (gati-chitra's)
export function getSetting(key: string): string | null;       // never throws
export function setSetting(key: string, value: string): void; // never throws
export function getJsonSetting<T>(key: string, fallback: T): T;
export function setJsonSetting(key: string, value: unknown): void;
// src/core/escape.ts (gati-chitra's src/render/xml.ts)
export function escapeXml(s: string): string;
// src/app/message.ts (unchanged port)
export function setMessageElement(el: HTMLElement | null): void;
export function showMessage(text: string, action?: { label: string; run: () => void }): void;
// src/app/scheme.ts (port)
export type SchemePref = 'light' | 'dark' | 'auto';
export function readPref(store: KeyValueStore | null): SchemePref;
export function writePref(store: KeyValueStore | null, pref: SchemePref): boolean;
export function isDark(pref: SchemePref, systemDark: boolean): boolean;
export function nextPref(current: SchemePref, systemDark: boolean): SchemePref;
// applyScheme and startSchemeWatcher keep gati-chitra's signatures
// src/app/chrome.ts (port)
export function headerHtml(): string;
export function mountChrome(doc: Document, store: KeyValueStore | null, onSchemeChange?: (scheme: 'light' | 'dark') => void): () => void;
```

**Steps:**
- [x] Brief.
- [x] Copy unchanged: `src/app/tokens.css`, `src/app/chrome.css`, `public/theme-init.js`. From gati-chitra's `src/app/style.css`, copy only the rules for buttons, icon buttons, `.action-label`, pill toggles, switches, `<dialog>`, corner strips and focus rings into our `src/app/style.css`.
- [x] Port with these changes, and nothing else:
  - `scheme.ts`: import `KeyValueStore` from `./settings`; use `THEME_KEY` from `../core/constants` where gati-chitra uses `SCHEME.storageKey`, and the literals `'#f5f5fa'` and `'#303030'` for `SCHEME.lightThemeColor` and `SCHEME.darkThemeColor`; define `SchemePref` in this file. Port `scheme.test.ts` with the same changes.
  - `message.ts`: unchanged. M1-T04 points it at the dock.
  - `icons.ts`: keep `ICONS.install`, `help`, `grid`, `external`, `briefcase`, `support`, `sun` and `moon`; add one icon per tool id (`gati-chitra`, `diff`, `anurup`); drop `logoSvg` and every other icon.
  - `chrome.ts`:
    - read `BRAND` from `../core/constants` and `escapeXml` from `../core/escape`;
    - the brand link shows `<img class="brand-icon" src="${import.meta.env.BASE_URL}brand/ucorz.svg" alt="" width="24" height="24">` and the name `Mudrak`, with `aria-label="Mudrak home"`;
    - the tools menu lists `BRAND.tools` with the icon for each `id` (the "ucorz apps" group is added once a second ucorz app exists);
    - render `#btn-install` and `#btn-help` with the `hidden` attribute (M3-T02 shows Install, M4-T05 shows Help);
    - add `data-testid="theme-switch"` to `#theme-toggle`;
    - texts say "Mudrak" wherever gati-chitra says "Gati-chitra".
- [x] `public/brand/ucorz.svg`, a placeholder until the owner supplies the logo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#34495e"/><path d="M7 7v6a5 5 0 0 0 10 0V7" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/></svg>`
- [x] Write the failing tests:
  - `settings.test.ts` (a fake store): `getJsonSetting('k', { a: 1 })` returns the fallback for a missing key and for invalid JSON; `setJsonSetting` then `getJsonSetting` round-trips; a store whose `setItem` throws doesn't make `setSetting` throw.
  - `escape.test.ts`: `escapeXml('<a href="x">&\'</a>')` is `'&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;'`.
  - `chrome.test.ts`: `headerHtml()` contains `Mudrak`, `brand/ucorz.svg`, `https://u77w41.github.io/resume/`, `https://u77w41.github.io/support-my-work/`, `Gati-chitra`, `Diff Checker`, `ANURUP` and `data-testid="theme-switch"`, and contains no `<script`.
  - `scheme.test.ts`: gati-chitra's tests, ported.
  - `chrome.spec.ts` (port of gati-chitra's, adapted):
    - `header shows the actions`: the header is 40–52 px tall; the Hire Me and Support my work links have the right `href`; the My Other Tools menu opens and lists the three tools; `#btn-install` and `#btn-help` are in the DOM and hidden.
    - `the page has no footer`.
    - `scheme follows system preference`: dark gives `html[data-scheme="dark"]` and a body background of `rgb(48, 48, 48)`; light gives `rgb(245, 245, 250)`.
    - `theme switch toggles and persists`: with light preference, clicking `theme-switch` gives `data-scheme="dark"` and `localStorage.StackColorScheme === 'dark'`; after a reload it stays dark.
    - `support link hides on phones`: at 390×844 the Support my work link isn't visible.
- [x] Run the tests and see them fail. Implement: `index.html` loads `theme-init.js` in `<head>` before any CSS, as a plain `<script src>` (never inline). `main.ts` imports `@fontsource/lato` and the CSS files, then calls `mountChrome(document, safeStore())`.
- [x] Checks: `npm run lint && npm test && npm run build && npm run check:dist && npm run test:e2e -- --project=chromium`
- [x] Record, then commit: `feat(app): port gati-chitra header, tokens and theme [M1-T03]`

**Done when:** the header matches gati-chitra's, with the ucorz mark and "Mudrak"; the tests pass.

---

### M1-T04: Studio layout

**Tier:** 2 · **Depends on:** M1-T03 · **Read:** spec §10 (workspace, wireframe, dock, phones); index §5

**Files:**
- Create: `src/app/layout-math.ts`, `src/app/layout-math.test.ts`, `src/app/splitter.ts`, `src/app/splitter.test.ts`, `src/app/layout.ts`, `src/app/shell.css`, `tests/e2e/layout.spec.ts`, `tests/e2e/mobile.spec.ts`
- Modify: `src/app/main.ts`

**Interfaces:**
```ts
// src/app/layout-math.ts (pure)
export interface LayoutState { explorerWidth: number; explorerOpen: boolean; split: number }
export const DEFAULT_LAYOUT: LayoutState;   // { explorerWidth: 248, explorerOpen: true, split: 0.55 }
export function clampExplorerWidth(px: number): number;   // LAYOUT.explorerMin to explorerMax
export function clampSplit(f: number): number;            // LAYOUT.splitMin to splitMax
export function parseLayout(raw: string | null): LayoutState;
export function serializeLayout(s: LayoutState): string;
// src/app/splitter.ts (adapted from gati-chitra's one-splitter version)
export function setupSplitter(env: {
  handle: HTMLElement; get(): number; set(v: number): void;
  step: number; min: number; max: number;
  fromPointer(e: PointerEvent): number;   // value for a pointer position
  onReset(): void;                        // double-click
}): () => void;
// src/app/layout.ts
export type Panel = 'files' | 'editor' | 'preview';
export interface LayoutApi {
  explorer: HTMLElement; editor: HTMLElement; preview: HTMLElement; status: HTMLElement;
  dock: HTMLElement; dockMessage: HTMLElement; dockActions: HTMLElement;
  showPanel(p: Panel): void; toggleExplorer(): void;
}
export function mountLayout(root: HTMLElement): LayoutApi;
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `layout-math.test.ts`:
    - `clampExplorerWidth(100)` is 180, `(500)` is 420 and `(300)` is 300;
    - `clampSplit(0.1)` is 0.2 and `clampSplit(0.9)` is 0.8;
    - `parseLayout(null)` and `parseLayout('{bad')` equal `DEFAULT_LAYOUT`;
    - `parseLayout('{"explorerWidth":9999,"explorerOpen":false,"split":0.5}')` is `{ explorerWidth: 420, explorerOpen: false, split: 0.5 }`;
    - `serializeLayout` followed by `parseLayout` round-trips.
  - `splitter.test.ts` (a fake handle that records listeners and attributes): ArrowRight adds `step`, ArrowLeft subtracts it, Home sets `min`, End sets `max`, all clamped; `aria-valuenow` follows the value; a double-click calls `onReset`.
  - `layout.spec.ts`:
    - `three cards on desktop`: at 1440×900, `card-explorer`, `card-editor` and `card-preview` are visible, plus `dock` and `status-bar`.
    - `splitter moves with arrow keys`: focus `splitter-left` and press ArrowRight twice; the explorer is 32 px wider; after a reload the width is kept.
    - `dock collapses and remembers`: `dock-toggle` hides the dock body; after a reload it's still collapsed.
    - `Mod+\ toggles the explorer`.
    - `axe finds no violations on the empty shell` (`@axe-core/playwright`, tags `wcag2a` and `wcag2aa`).
  - `mobile.spec.ts` (runs in the `mobile-chrome` and `mobile-safari` projects only): `phone shows one panel`: the three phone tabs are visible and exactly one card is visible; tapping `phone-tab-preview` shows `card-preview`.
- [x] Run the tests and see them fail.
- [x] Implement:
  - `layout.ts` builds spec §10's wireframe with the index §5 test ids: the Explorer card, the Editor card (with `editor-tabs`, the editor host, the diagnostics area and `status-bar` with its six `status-*` spans), and the Preview card with the dock under it. The dock has a title "Sync & export", `dock-toggle`, `dock-message` (`aria-live="polite"`) and an actions area (`dockActions`) that later tasks fill.
  - Two splitters: `splitter-left` sets the explorer width in px (`step` `LAYOUT.splitterStepPx`); `splitter-right` sets the editor/preview split as a fraction (`step` 0.02). Both have `role="separator"` and `aria-valuenow`, and a double-click resets them to `DEFAULT_LAYOUT`.
  - Below `LAYOUT.phoneMaxWidth` px, the phone tabs show and `showPanel` shows one card at a time; the editor is 60dvh high.
  - Persist the layout under `SETTINGS_KEYS.layout` and the dock state under `SETTINGS_KEYS.dock` with the `settings.ts` helpers.
  - `main.ts` calls `mountLayout`, then `setMessageElement(layout.dockMessage)`.
- [x] Checks: `npm run lint && npm test && npm run build && npm run check:dist && npm run test:e2e -- --project=chromium --project=mobile-chrome`
- [x] Record, then commit: `feat(app): three-card studio layout with splitters and phone tabs [M1-T04]`

**Done when:** the layout matches spec §10 on desktop and phone; axe is clean; the tests pass.

---

### M1-T05: Engine API notes

**Tier:** 1 · **Depends on:** M1-T01 · **Read:** `docs/notes/typst-ts-api.md`; spec §6.1

**Files:**
- Modify: `package.json` (add the three typst.ts packages at `0.8.0-rc4`), `docs/notes/typst-ts-api.md`, `src/repo.test.ts`
- Create: `scripts/measure-engine.mjs`, `scripts/engine-sizes.json`

**Interfaces:** `scripts/engine-sizes.json` has the shape `{ "compiler": { "raw": number, "gzip": number }, "renderer": { "raw": number, "gzip": number } }`.

**Steps:**
- [x] Brief.
- [x] Install the engine: `npm install @myriaddreamin/typst.ts@0.8.0-rc4 @myriaddreamin/typst-ts-web-compiler@0.8.0-rc4 @myriaddreamin/typst-ts-renderer@0.8.0-rc4`
- [x] Add to `src/repo.test.ts` the test `engine packages match ENGINE`: in `package.json`, all three packages have the version `ENGINE.tsVersion`. Run it and see it pass.
- [x] Run each command in the notes' checklist. Mark every line `[ok file:line]`, or `[changed]` followed by the corrected text. No line may stay `[?]`.
- [x] `scripts/measure-engine.mjs`: read both `.wasm` files from `node_modules`, gzip them at level 9 with `node:zlib`, and write `scripts/engine-sizes.json`. Run it.
- [x] For every `[changed]` line, add a `DECISIONS.md` line `M1-T05: <what differs>`. If a difference breaks spec §6 (for example, no way to pass `js: false`), stop (AGENTS.md §6.2).
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `docs(engine): verify typst.ts API notes and record engine sizes [M1-T05]`

**Done when:** the notes contain no `[?]` marks; `engine-sizes.json` exists; the tests pass.

---

### M1-T06: Default fonts

**Tier:** 2 · **Depends on:** M1-T05 · **Read:** spec §6.3; the engine notes' Fonts section

**Files:**
- Create: `scripts/fetch-fonts.mjs`, `scripts/fonts.lock.json`, `scripts/font-manifest.mjs`, `public/fonts/` (the 17 files in `FONT_FILES`), `public/fonts/manifest.json`, `public/fonts/LICENSES/` (`OFL-Libertinus.txt`, `GUST-NewCM.txt`, `DejaVu.txt`), `scripts/fonts.test.ts`
- Modify: `package.json` (scripts `fonts:fetch` and `fonts:manifest`)

**Interfaces:** `public/fonts/manifest.json` has the shape `{ "version": 1, "lazy": boolean, "fonts": [{ "file": string, "info"?: unknown }] }`, in `FONT_FILES` order.

**Steps:**
- [ ] Brief.
- [ ] Write the failing test `scripts/fonts.test.ts`:
  - every name in `FONT_FILES` exists in `public/fonts/` and is larger than 10 KB;
  - its SHA-256 equals the value in `scripts/fonts.lock.json`;
  - `manifest.json` lists exactly `FONT_FILES`, in order;
  - when `lazy` is true, every entry has `info`.
- [ ] `fetch-fonts.mjs`: download `https://raw.githubusercontent.com/typst/typst-assets/${ENGINE.assetsTag}/files/fonts/<file>` for every name into `public/fonts/`. With `--update` it writes the lock file; without it, it fails if any hash differs. Run it with `--update` once.
- [ ] `font-manifest.mjs`: in Node, initialise `createTypstFontBuilder()` with the compiler WASM read from `node_modules`, call `getFontInfo` for each file, and write the manifest with `lazy: true`. If `getFontInfo` can't run in Node, write the entries without `info` and set `lazy: false`. In that case, add `M1-T06: fonts preload eagerly because <reason>` to `DECISIONS.md` (spec §6.3 allows this).
- [ ] Copy the three licence texts. Libertinus: SIL OFL 1.1. New Computer Modern: GUST Font License. DejaVu: the Bitstream Vera / DejaVu licence. Take them from the upstream font projects or the typst-assets repository.
- [ ] Run the tests and see them pass. Checks: `npm run lint && npm test && npm run build && npm run check:dist`
- [ ] Record, then commit: `feat(fonts): vendor Typst default fonts with manifest and licences [M1-T06]`

**Done when:** 17 fonts and 3 licences are committed; the lock and the manifest match; the tests pass.

---

### M1-T07: Engine worker: compile, diagnostics, page sizes

**Tier:** 3 · **Depends on:** M1-T02, T05, T06 · **Read:** spec §5, §6.1, §6.2, §6.6; the engine notes (all of them)

**Files:**
- Create: `tsconfig.worker.json`, `src/engine/engine.worker.ts`, `src/engine/compiler.ts`, `src/engine/renderer.ts`, `src/engine/fonts.ts`, `src/engine/client.ts`, `src/engine/client.test.ts`, `src/core/diagnostics.ts`, `src/core/diagnostics.test.ts`, `src/app/test-hook.ts`, `tests/e2e/engine.spec.ts`, `tests/fixtures/diagnostics.json`
- Modify: `src/app/main.ts`, `package.json` (`build` script)

**Interfaces:**
```ts
// src/engine/client.ts
export interface CompileResult { ok: boolean; ms: number; pages: PageSize[]; diagnostics: Diagnostic[]; missingPackages: string[] }
export interface EngineClientOptions {
  compilerWasmUrl: string; rendererWasmUrl: string; fontManifestUrl: string;
  createWorker?: () => Worker;                       // tests inject a fake
  compileModule?: (url: string, onBytes: (loaded: number, total: number) => void) => Promise<WebAssembly.Module>;
}
export interface EngineClient {
  readonly ready: Promise<{ typstVersion: string }>;
  onProgress(cb: (p: EngineProgress) => void): () => void;
  openProject(p: { mainFile: string; files: EngineFile[]; packages?: PackageBlob[]; fonts?: ArrayBuffer[]; fontKey?: string }): void;   // defaults: [], [], ''
  updateFile(file: EngineFile): void;
  removeFile(path: string): void;
  compile(mainFile: string): Promise<CompileResult>;
  query(mainFile: string, selector: string, field?: string): Promise<unknown>;
  dispose(): void;
}
export function createEngineClient(opts: EngineClientOptions): EngineClient;
// src/core/diagnostics.ts
export interface RawDiagnostic { package: string; path: string; severity: string; range: string; message: string }
export function parseRange(range: string): { line: number; col: number; endLine: number; endCol: number } | null; // 1-based
export function normalizeDiagnostic(raw: RawDiagnostic): Diagnostic;
// src/app/test-hook.ts
export function exposeTestHook(api: Record<string, unknown>): void; // sets window.__mudrak only when location.search has e2e=1
```

**Steps:**
- [ ] Brief, plus a scratch plan if you are a smaller model (AGENTS.md §2.2).
- [ ] Worker type checks: create `tsconfig.worker.json` with `"extends": "./tsconfig.json"`, `"compilerOptions": { "lib": ["ES2022", "WebWorker"], "types": [] }`, `"include": ["src/**/*.worker.ts"]` and `"exclude": []`. Change the `build` script to `tsc --noEmit && tsc --noEmit -p tsconfig.worker.json && vite build`.
- [ ] Write the failing `client.test.ts`, using a fake `Worker` (an object with `postMessage` and `onmessage`):
  - `routes replies by reqId`: two compiles in flight, replies in reverse order, and each promise gets its own result.
  - `ready resolves with typstVersion`.
  - `progress events reach subscribers, and unsubscribe stops them`.
  - `openProject transfers ArrayBuffers`: the fake records the transfer list.
- [ ] Implement `client.ts`:
  - Compile the module on the page with `WebAssembly.compileStreaming`. Count the bytes by wrapping the response body in a `TransformStream`, and keep the `content-type` header.
  - Post `{ t: 'init', module, rendererUrl, fontManifestUrl }`.
  - Route replies by `reqId`.
- [ ] Implement the worker:
  - `compiler.ts`: `init` with `getModule: () => module`, `disableDefaultFontAssets()` and `loadFonts` from the manifest (`fonts.ts`); then `openProject` (`resetShadow()`, then `addSource` for text and `mapShadow` for bytes, all at `/` + path), `updateFile`, `removeFile` (`unmapShadow`), `compile` (vector format, `diagnostics: 'full'`, `root: '/'`), and `query`.
  - `renderer.ts`: keep one render session per open project (engine notes, Renderer). After each successful compile, call `manipulateData({ action: 'reset', data })`, then `retrievePagesInfo()` gives `pages`.
  - `engine.worker.ts`: the message router, which converts thrown errors into `{ t: 'error', reqId, message }`.
- [ ] Get real diagnostics. Write a temporary e2e test that compiles three broken documents (an unknown variable, a missing file, a syntax error), and save the raw `diagnostics` arrays to `tests/fixtures/diagnostics.json`. Then write `diagnostics.test.ts` from those samples: `parseRange` gives the right 1-based numbers, `normalizeDiagnostic` maps `severity` to `'error'` or `'warning'`, strips a leading `/` from `path` (project paths have none), and turns an empty `package` into `undefined`. Implement until they pass, then delete the temporary test.
- [ ] Wire `main.ts`: create the engine client at startup with `?url` imports of both WASM files and `${import.meta.env.BASE_URL}fonts/manifest.json`, then call `exposeTestHook({ engine })`.
- [ ] Write `engine.spec.ts` (open `./?e2e=1` and drive `window.__mudrak.engine`):
  - `compiles hello world`: `ok` is true; one page, about 595 × 842 pt.
  - `reports a diagnostic`: `#let x =` gives one error with `path: 'main.typ'` and `line: 1`.
  - `sys.version matches ENGINE`: compile `#metadata(str(sys.version)) <v>` and query `<v>` with field `value`; the result (its first element, if it's an array) equals `ENGINE.typstVersion`.
  - `multi-file VFS`: `main.typ` includes `chapters/a.typ` and shows `#image("img/x.svg")`; it compiles with no errors.
- [ ] Checks: `npm run lint && npm test && npm run build && npm run check:dist && npm run test:e2e -- --project=chromium`. Then run `engine.spec.ts` in Firefox and WebKit too. If posting the module fails there, let the worker fetch the URL itself, and add a `DECISIONS.md` line.
- [ ] Ask for a cross-review (index prompt 2.5.1). Record, then commit: `feat(engine): typst.ts worker with compile, diagnostics and page sizes [M1-T07]`

**Done when:** the e2e tests pass in Chromium, Firefox and WebKit; no file under `src/app/` imports typst.ts at runtime (`grep -rn "@myriaddreamin" src/app` shows only `import type` lines and `?url` imports).

---

### M1-T08: Preview

**Tier:** 3 · **Depends on:** M1-T04, T07 · **Read:** spec §6.7, §12.2 items 2–3; index §5

**Files:**
- Create: `src/app/preview/preview.ts`, `src/app/preview/pages.ts`, `src/app/preview/zoom.ts`, `src/app/preview/zoom.test.ts`, `src/app/preview/links.ts`, `src/app/preview/links.test.ts`, `src/app/preview/preview.css`, `tests/e2e/preview.spec.ts`, `tests/fixtures/docs/long.typ`, `tests/fixtures/docs/links.typ`
- Modify: `src/engine/engine.worker.ts`, `src/engine/renderer.ts`, `src/engine/client.ts` (add `renderPages`), `src/app/main.ts`

**Interfaces:**
```ts
// client.ts (added)
renderPages(pages: number[]): Promise<RenderedPage[]>;
// links.ts
export function classifyHref(href: string): 'internal' | 'external' | 'blocked';
export function installLinkGuard(container: HTMLElement, onBlocked: () => void): () => void;
// zoom.ts
export function fitWidthZoom(containerPx: number, pageWidthPt: number): number;
export function fitPageZoom(containerW: number, containerH: number, pageWpt: number, pageHpt: number): number;
export function nextZoom(current: number, dir: 1 | -1): number; // steps from PREVIEW.zoomSteps, clamped
// preview.ts
export interface PreviewApi { show(result: CompileResult): Promise<void>; setZoom(z: number | 'fit-width' | 'fit-page'): void; goToPage(i: number): void; currentPage(): number }
export function mountPreview(el: HTMLElement, engine: EngineClient, opts: { onMessage(text: string): void }): PreviewApi;
```

**Steps:**
- [ ] Brief, plus a scratch plan if you are a smaller model.
- [ ] Write the failing unit tests:
  - `classifyHref`:
    - `'javascript:alert(1)'`, `'JavaScript:x'`, `' javascript:x'`, `'data:text/html,x'`, `'vbscript:x'`, `'file:///etc'` and `'/relative'` are all `'blocked'`;
    - `'https://typst.app'`, `'http://a.b'` and `'mailto:a@b.c'` are `'external'`;
    - `'#loc-12'` is `'internal'`.
  - `zoom`:
    - `fitWidthZoom(800, 595.28)` is close to `800 / (595.28 * 96 / 72)` (4 decimal places);
    - `nextZoom(1, 1)` is `1.1`; `nextZoom(4, 1)` is `4`; `nextZoom(0.25, -1)` is `0.25`; `nextZoom(1.05, 1)` is `1.1`.
- [ ] Worker: `renderPages(indices)` returns one SVG string per page with `data_selection: { body: true, defs: true, css: true, js: false }`. Record in `DECISIONS.md` which method you used, a `window` rect per page or splitting one full SVG, and why (measure both on `long.typ`).
- [ ] Preview:
  - Placeholders are sized from `pages` × zoom × `PREVIEW.pxPerPt`.
  - An `IntersectionObserver` requests pages within the viewport ± one screen.
  - A page's markup is replaced only when its SVG hash changed. Never keep more than `PREVIEW.maxRenderedPages` pages rendered.
  - Keep the scroll anchor (page index and offset fraction) across recompiles and zoom changes.
  - Floating controls (page navigation, fit width, fit page, zoom); the default is fit width; Ctrl/Cmd+wheel over the preview zooms by `nextZoom`; zoom is persisted under `SETTINGS_KEYS.zoom`. Zoom changes the SVG's width and height, never a CSS transform.
  - `installLinkGuard` on the container: internal links scroll; external links `window.open(href, '_blank', 'noopener,noreferrer')`; blocked links call `onBlocked`, which shows `MSG.linkBlocked`.
  - After a failed compile the last good pages stay, and `preview-error-badge` shows "N errors".
  - `engine-progress` shows `MSG.engineLoading` until the engine is ready.
- [ ] Fixtures. `long.typ`: `#set page(width: 10cm, height: 10cm)` followed by a `#for i in range(60) [...]` loop with a heading, `#lorem(20)` and `#pagebreak(weak: true)`. `links.typ`: one `javascript:alert(1)` link, one `https://typst.app` link, and one internal link to a `<target>` label on page 2.
- [ ] Write `preview.spec.ts`:
  - `shows the template page`: at least one `[data-testid=page] svg` appears, and the preview contains no `script` element.
  - `keeps at most 12 pages rendered`: open `long.typ` through the test hook and scroll to the end; the count of `[data-testid=page] svg` never goes above 12.
  - `blocks javascript links`: click the bad link; the URL doesn't change and `dock-message` shows `MSG.linkBlocked`.
  - `zoom buttons change the zoom level`.
  - `last good render stays on error`.
- [ ] Checks (all five, including e2e in Chromium). Ask for a cross-review. Record, then commit: `feat(preview): virtualized SVG pages with zoom and link guard [M1-T08]`

**Done when:** the tests pass; no `<script>` ever appears inside `preview`; the DECISIONS line about the render method exists.

---

### M1-T09: Editor and compile loop

**Tier:** 2 · **Depends on:** M1-T04, T07 · **Read:** spec §6.5, §6.6, §9.1 (Must items); index §5

**Files:**
- Create: `src/engine/scheduler.ts`, `src/engine/scheduler.test.ts`, `src/core/words.ts`, `src/core/words.test.ts`, `src/app/editor/editor.ts`, `src/app/editor/typst-lang.ts`, `src/app/editor/lint.ts`, `src/app/diagnostics-view.ts`, `src/app/status.ts`, `tests/e2e/editor.spec.ts`
- Modify: `package.json` (the seven `@codemirror/*` packages and `codemirror-lang-typst@0.6.0`, versions from index §3.1), `src/app/main.ts`

**Interfaces:**
```ts
// scheduler.ts
export function createCompileScheduler(opts: {
  debounceMs: number; run: () => Promise<CompileResult>; onResult: (r: CompileResult) => void;
  setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void;
}): { schedule(immediate?: boolean): void; dispose(): void };
// editor.ts
export interface EditorApi { setDoc(text: string): void; getDoc(): string; setDiagnostics(d: Diagnostic[]): void; goTo(line: number, col: number): void; focus(): void; setWrap(on: boolean): void }
export function createEditor(el: HTMLElement, opts: { doc: string; onChange(text: string): void; onCursor(line: number, col: number): void }): EditorApi;
// src/core/words.ts
export function countWords(text: string): number;   // matches of /[\p{L}\p{N}]+/gu
```

**Steps:**
- [ ] Brief.
- [ ] Write the failing `scheduler.test.ts` (Vitest fake timers):
  - three `schedule()` calls within 300 ms cause one `run`;
  - a `schedule()` while a run is in flight causes exactly one more run after it;
  - `schedule(true)` runs at once;
  - `onResult` gets the results in order;
  - after `dispose()` nothing runs.
- [ ] Write the failing `words.test.ts`: `countWords('')` is 0; `countWords('Hello, wörld 42')` is 3; `countWords('= Title\n#lorem(2)')` is 3.
- [ ] Implement the scheduler. Then the editor:
  - Line numbers, bracket matching, auto-close for `[ ( { " $`, history, search and replace (`@codemirror/search`; Mod+F opens the panel, Mod+H opens it with the replace field focused), and comment toggling (Mod+/).
  - Lazy-load `typst_lezer()` from `codemirror-lang-typst/lezer` in `typst-lang.ts`, and map its highlight tags to the `--hl-*` tokens.
  - `lint.ts` turns `Diagnostic[]` into CodeMirror lint ranges.
  - The wrap toggle sits in the corner strip and is persisted under `SETTINGS_KEYS.wrap`.
- [ ] `diagnostics-view.ts`: the summary ("2 errors · 1 warning") and the list (`path:line:col`, a severity icon, the message). Clicking an item calls `goTo`. An entry with a `package` shows `@preview/name:version` instead of the path and isn't clickable. Warnings never hide the preview. `status.ts`: `status-cursor` (`Ln 4, Col 9`), `status-words` (`≈ N words`, from `countWords`, updated at most once a second), `status-typst` (`Typst <version>` from `ready`), `status-compile` (`84 ms`) and `status-save`. `status-offline` stays empty until M3-T02.
- [ ] Wire `main.ts`: editor change, then `engine.updateFile`, then `scheduler.schedule()`; on the result, update the preview, the diagnostics and the status. `Mod+Enter` and the Compile action call `schedule(true)`.
- [ ] Write `editor.spec.ts`:
  - `typing updates the preview`: type a new heading, and the preview SVG changes within 3 s.
  - `shows and jumps to an error`: append `#let x =`; the summary reads `1 error`; clicking the item moves `status-cursor` to that line.
  - `types while engine loads`: use `page.route` to delay the compiler `.wasm` response by 3 s; while `engine-progress` is visible, type text and expect it in the editor.
- [ ] Checks (all five). Record, then commit: `feat(editor): CodeMirror Typst editor with debounced compile and diagnostics [M1-T09]`

**Done when:** the tests pass; the initial JS budget will be checked in M1-T12, so keep the language support lazy now.

---

### M1-T10: Project storage and first run

**Tier:** 2 · **Depends on:** M1-T08, T09 · **Read:** spec §7.1 (autosave, main file), §15; index §4, §6

**Files:**
- Create: `src/core/hash.ts`, `src/core/hash.test.ts`, `src/storage/db.ts`, `src/storage/project-store.ts`, `src/storage/idb-store.ts`, `src/storage/idb-store.test.ts`, `src/app/project-loader.ts`, `public/templates/index.json`, `public/templates/academic-paper/main.typ`, `public/templates/academic-paper/refs.bib`, `public/templates/academic-paper/figure.svg`, `tests/e2e/first-run.spec.ts`
- Modify: `package.json` (`idb@8.0.4`, and `fake-indexeddb@6.2.9` as a dev dependency), `src/app/main.ts`, `src/app/test-hook.ts` usage (add `store`)

**Interfaces:**
```ts
export function sha256Hex(data: Uint8Array | string): Promise<string>; // lowercase hex of the UTF-8 bytes for strings
export interface MudrakSchema extends DBSchema { /* one entry per store below, typed with the spec §15 types */ }
export function openMudrakDb(name?: string): Promise<IDBPDatabase<MudrakSchema>>; // DB.name by default, DB.version
export interface ProjectStore {
  listProjects(): Promise<Project[]>;                     // newest updatedAt first, trashed excluded
  getProject(id: ProjectId): Promise<Project | undefined>;
  createProject(input: { name: string; origin: Project['origin']; mainFile: string; files: NewFile[]; folders?: string[]; id?: ProjectId }): Promise<Project>; // atomic; a given id is kept (M5-T09)
  updateProject(id: ProjectId, patch: Partial<Pick<Project, 'name' | 'mainFile' | 'sync' | 'typstVersion'>>): Promise<Project>;
  listFiles(projectId: ProjectId): Promise<FileEntry[]>;  // trashed excluded
  readFile(projectId: ProjectId, path: string): Promise<FileEntry | undefined>;
  writeText(projectId: ProjectId, path: string, text: string): Promise<FileEntry>;   // create or update; sets size, sha256, updatedAt; kind 'text'
  writeBinary(projectId: ProjectId, path: string, blob: Blob): Promise<FileEntry>;
}
export function createIdbStore(db: IDBPDatabase<MudrakSchema>): ProjectStore;
```

The version-1 stores, key paths and indexes (spec §15 names the stores; these are the exact definitions):

| Store | Key path | Indexes |
|---|---|---|
| `projects` | `id` | — |
| `files` | `id` | `byProject` on `projectId`; `byProjectPath` on `['projectId', 'path']` (not unique: a trashed file may share a path with a live one) |
| `folders` | `['projectId', 'path']` | `byProject` on `projectId` |
| `sync` | `fileId` | `byProject` on `projectId` |
| `history` | `id` | `byFile` on `fileId`; `byProject` on `projectId` |
| `packages` | `spec` | — |
| `fonts` | `id` | `byProject` on `projectId` |
| `handles` | `key` | — (values `{ key: string; handle: FileSystemDirectoryHandle }`) |
| `kv` | `key` | — (values `{ key: string; value: unknown }`) |

New ids come from `crypto.randomUUID()`. A `NewFile` with an `id` keeps it.

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `hash.test.ts`: `sha256Hex('abc')` is `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`.
  - `idb-store.test.ts` (`import 'fake-indexeddb/auto'`, a fresh database name per test):
    - `createProject stores project and files together`;
    - `createProject is atomic`: a file with a bad path makes it throw, and afterwards `listProjects()` is empty;
    - `writeText updates sha256, size and updatedAt`;
    - `listProjects orders by updatedAt desc`;
    - `readFile returns undefined for a missing path`;
    - `a NewFile id is kept`: `createProject` with `files: [{ path: 'a.typ', text: 'x', id: 'f-1' }]` stores the file with `id: 'f-1'`;
    - `the database has the version-1 stores`: the store names, key paths and indexes equal the table above.
- [ ] Implement `hash.ts`, `db.ts` (the table above, in an `upgrade` callback for version 1) and `idb-store.ts`. In `createProject`, every write happens in one `readwrite` transaction over `projects`, `files` and `folders`.
- [ ] Template. Create `public/templates/index.json` as `[{ "id": "academic-paper", "name": "Academic Paper", "main": "main.typ", "files": ["main.typ", "refs.bib", "figure.svg"] }]`, then add the three template files below.
  - `main.typ`:
    ```typst
    #set document(title: "A Short Paper", author: "Your Name")
    #set page(paper: "a4", margin: (x: 2cm, y: 2.5cm), numbering: "1")
    #set text(size: 11pt, lang: "en")
    #set par(justify: true)
    #set heading(numbering: "1.1")
    #set math.equation(numbering: "(1)")

    #align(center)[
      #text(size: 17pt, weight: "bold")[A Short Paper]
      #v(0.4em)
      Your Name · Your Institution
    ]

    #block(inset: (x: 1.5cm))[*Abstract.* #lorem(45)]

    = Introduction
    #lorem(60) This builds on earlier work @knuth1984.

    = Method
    The energy of a particle is given by @eq-energy.
    $ E = m c^2 $ <eq-energy>

    #figure(image("figure.svg", width: 55%), caption: [A simple figure.]) <fig-diagram>
    As @fig-diagram shows, #lorem(30)

    = Results
    #figure(
      table(columns: 3, [*Trial*], [*Time (s)*], [*Error*], [1], [0.42], [0.010], [2], [0.39], [0.008]),
      caption: [Results of two trials.],
    )

    = Conclusion
    #lorem(40)

    #bibliography("refs.bib")
    ```
  - `refs.bib`: `@book{knuth1984, title = {The TeXbook}, author = {Knuth, Donald E.}, publisher = {Addison-Wesley}, year = {1984}}`
  - `figure.svg`: `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120"><rect x="10" y="10" width="90" height="100" rx="8" fill="#34495e"/><circle cx="170" cy="60" r="45" fill="#ecf0f1" stroke="#34495e" stroke-width="4"/></svg>`
- [ ] `project-loader.ts`:
  - On startup, open the project in `SETTINGS_KEYS.currentProject`. If there is none, create "Academic Paper" from the template with origin `'template'`.
  - Send all its files to the engine with `openProject`, and show `mainFile` in the editor.
  - Each edit is saved with `writeText` after `TIMING.autosaveMs`, and `status-save` shows `MSG.savedLocally`. Mod+S saves at once and compiles at once (`schedule(true)`); M2-T13 and M5-T06 add history and sync to it.
- [ ] Write `first-run.spec.ts`:
  - `first visit shows the compiled template`: three or more pages render, with no diagnostics.
  - `edits survive a reload`: type `Hello Mudrak`, wait for `Saved locally`, reload, and the text is still there.
- [ ] Checks (all five). Record, then commit: `feat(storage): IndexedDB project store and first-run template [M1-T10]`

**Done when:** the tests pass; the template compiles with zero errors.

---

### M1-T11: PDF export

**Tier:** 1 · **Depends on:** M1-T10 · **Read:** spec §6.8, §12.2 item 3

**Files:**
- Create: `src/app/download.ts`, `src/app/download.test.ts`, `src/app/dialogs/export.ts`, `tests/e2e/export.spec.ts`
- Modify: `src/engine/engine.worker.ts`, `src/engine/compiler.ts`, `src/engine/client.ts` (add `exportPdf`), `src/app/main.ts`

**Interfaces:** `exportPdf(mainFile: string): Promise<Uint8Array>`; `downloadBlob(blob: Blob, filename: string): void`; `slugify(name: string): string`.

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `download.test.ts`: `slugify('Academic Paper')` is `'academic-paper'`; `slugify('  Ä/b:c  ')` is `'a-b-c'`; `slugify('')` is `'document'`.
  - `export.spec.ts`:
    - `exports a PDF`: click `btn-export`, then `export-pdf`; a download named `academic-paper.pdf` starts with `%PDF-`.
    - `Mod+Shift+E exports a PDF`.
- [ ] Implement:
  - The worker compiles with `format: CompileFormatEnum.pdf` and transfers the buffer.
  - `downloadBlob` uses an `<a download>` and revokes the object URL after the click. It never navigates.
  - `btn-export` sits in the dock's actions area as the only filled (accent) button in the app. It opens the Export dialog (`dialog-export`), which has `export-pdf` for now.
- [ ] Checks (all five). Record, then commit: `feat(export): PDF export from the worker [M1-T11]`

**Done when:** the tests pass.

---

### M1-T12: Hardening and CI

**Tier:** 2 · **Depends on:** M1-T11 · **Read:** spec §3, §8.1, §8.2, §12.2 items 1, 6, 9; index §3.3

**Files:**
- Create: `tsconfig.sw.json`, `scripts/vite-plugins.ts` (port of gati-chitra's `siteFilesPlugin` and `swPlugin`, plus `cspPlugin`), `scripts/cache-lists.ts`, `scripts/cache-lists.test.ts`, `src/sw/sw.ts`, `src/sw/sw-logic.ts`, `src/sw/sw-logic.test.ts`, `src/app/sw-register.ts` (port), `src/app/frame-guard.ts`, `src/app/frame-guard.test.ts`, `404.html`, `tests/support/csp.ts`, `tests/e2e/security.spec.ts`, `tests/e2e/network.spec.ts`, `.github/workflows/deploy.yml`, `.github/dependabot.yml`
- Modify: `scripts/check-dist.mjs` (full version), `vite.config.ts` (plugins; `404.html` as a second input), `package.json` (`build` script), every existing `tests/e2e/*.spec.ts` (import `test` from `../support/csp`)

**Interfaces:**
```ts
// src/sw/sw-logic.ts (bundled into sw.js; M3-T01 adds to it)
export interface CacheLists { shell: string[]; engine: string[]; fonts: string[] }   // URL paths under BASE_PATH
export interface CacheIds { buildId: string; engineId: string; fontsId: string }
export function cacheNamesFor(ids: CacheIds): { shell: string; engine: string; fonts: string };   // mudrak-shell-<buildId>, mudrak-engine-<engineId>, mudrak-fonts-<fontsId>
export function cachesToDelete(existing: string[], current: string[]): string[];   // names with CACHE_PREFIX that aren't current
export type RequestKind = 'navigation' | 'shell' | 'engine' | 'fonts' | 'pass';
export function classifyRequest(req: { url: string; method: string; mode: string }, scope: string, lists: CacheLists): RequestKind;
// scripts/cache-lists.ts (Node, build time)
export function splitCacheLists(files: string[], base: string): CacheLists;   // files are dist-relative paths
export function listId(entries: { url: string; hash: string }[]): string;     // first 10 hex chars of sha256 over sorted `url:hash` lines
// src/app/frame-guard.ts
export function isFramed(win: { top: unknown; self: unknown }): boolean;
```
`splitCacheLists` rules: skip `sw.js`, `*.map`, `sitemap.xml`, `og-image.png`, anything under `font-packs/` and `fonts/LICENSES/`, and `brand/*.png`. Put `*.wasm` in `engine`, other files under `fonts/` in `fonts`, and everything else in `shell`. Add the base URL itself to `shell`. Each list is sorted and has no duplicates.

**Steps:**
- [ ] Brief.
- [ ] Service-worker type checks: copy gati-chitra's `tsconfig.sw.json`, and change the `build` script to `tsc --noEmit && tsc --noEmit -p tsconfig.worker.json && tsc --noEmit -p tsconfig.sw.json && vite build`.
- [ ] Write the failing tests:
  - `cache-lists.test.ts`:
    - `splitCacheLists(['index.html', '404.html', 'assets/a-1.js', 'assets/a-1.js.map', 'assets/typst_ts_web_compiler_bg-x.wasm', 'fonts/manifest.json', 'fonts/NewCM10-Regular.otf', 'fonts/LICENSES/OFL.txt', 'font-packs/NotoColorEmoji.ttf', 'sw.js', 'templates/index.json'], '/Mudrak/')` gives `shell: ['/Mudrak/', '/Mudrak/404.html', '/Mudrak/assets/a-1.js', '/Mudrak/index.html', '/Mudrak/templates/index.json']`, `engine: ['/Mudrak/assets/typst_ts_web_compiler_bg-x.wasm']` and `fonts: ['/Mudrak/fonts/NewCM10-Regular.otf', '/Mudrak/fonts/manifest.json']`;
    - `listId` is 10 lowercase hex characters, doesn't depend on entry order, and changes when one hash changes.
  - `sw-logic.test.ts`:
    - `cacheNamesFor({ buildId: 'b', engineId: 'e', fontsId: 'f' })` is `{ shell: 'mudrak-shell-b', engine: 'mudrak-engine-e', fonts: 'mudrak-fonts-f' }`;
    - `cachesToDelete(['mudrak-shell-a', 'mudrak-shell-b', 'gati-chitra-x', 'other'], ['mudrak-shell-b'])` is `['mudrak-shell-a']`;
    - with scope `https://ucorz.github.io/Mudrak/` and lists holding `/Mudrak/index.html`: a navigation GET to `https://ucorz.github.io/Mudrak/` is `'navigation'`; a GET to `…/Mudrak/index.html` with mode `cors` is `'shell'`; a cross-origin URL, a URL outside the scope (`https://ucorz.github.io/other/x.js`), a same-origin URL in no list, and any POST are `'pass'`.
  - `frame-guard.test.ts`: `isFramed({ top: 1, self: 1 })` is false; `isFramed({ top: 1, self: 2 })` is true.
  - `security.spec.ts`:
    - `CSP meta is first in head and exact`: its content equals spec §12.2's policy joined on single spaces.
    - `framed page shows the banner`: `page.setContent` with an `<iframe>` pointing at the app; inside the frame, `banner-framed` is visible.
  - `network.spec.ts`, test `every request is same-origin`: open the app, edit, compile and export a PDF; every request URL has the page's origin.
  - `tests/support/csp.ts`: a Playwright fixture (`test.extend`) that adds a `securitypolicyviolation` listener to every page and fails the test if one fires, or if a console message contains `Content Security Policy`.
- [ ] Run them and see them fail.
- [ ] Implement:
  - `cspPlugin` (`apply: 'build'`) inserts the exact CSP meta as the first child of `<head>`. The dev server gets no CSP.
  - `swPlugin` (port): collect the emitted files and `public/` files, call `splitCacheLists`, compute `CacheIds` with `listId` over each list (hashing each file's content with SHA-256), build `src/sw/sw.ts` as an IIFE, and replace `self.__LISTS__` and `self.__IDS__` with the JSON values.
  - The SW in this task: **install** precaches the shell list; **activate** deletes `cachesToDelete(keys, all three current names)`, then claims clients; **fetch** answers `'navigation'` network-first with a `TIMING.navigationTimeoutMs` timeout, falling back to the cached copy of that URL, then to the cached base URL (`index.html`); answers `'shell'` cache-first, and lets everything else (`'engine'`, `'fonts'`, `'pass'`) go to the network untouched until M3-T01; **message** `{ type: 'skipWaiting' }` calls `skipWaiting()`.
  - `sw-register.ts` (port): registers only in production builds, or with `?sw=1`. Its `showUpdate(onReload)` calls `showMessage(MSG.updateReady, { label: 'Reload', run: onReload })` until M3-T02 adds the toast.
  - `frame-guard.ts`: when framed, show `banner-framed` with `MSG.framed` and disable export and (later) Drive actions.
- [ ] Full `check-dist.mjs`:
  - the budgets from index §3.3, measured with `node:zlib` gzip at level 9;
  - every asset URL in `dist/*.html` and `dist/assets/*.js` starts with `BASE_PATH`;
  - the CSP string is exact;
  - no inline `<script>` (one `<script type="application/ld+json">` data block is allowed, from M6-T01) and no `on*=` attributes in any `dist/*.html`;
  - every URL in the shell list exists in `dist/`, and the shell list has no `.wasm` and nothing under `fonts/` or `font-packs/`;
  - each WASM file is at most 110 % of its size in `scripts/engine-sizes.json`.
- [ ] `deploy.yml`, ported from gati-chitra:
  - `permissions: contents: read` at the top; `pages: write` and `id-token: write` only on the deploy job.
  - Pin every action to a full commit SHA with a version comment. Keep gati-chitra's pins and versions, or look each one up with `gh api repos/<owner>/<action>/git/ref/tags/<tag>`; note which in `DECISIONS.md`.
  - `BASE_PATH="/${{ github.event.repository.name }}/"` (giving `/Mudrak/`), or `/` for a repository named `<owner>.github.io`.
  - Steps: `npm ci`, `npx playwright install --with-deps`, `npm run lint`, `npm test`, `npm run build`, `npm run check:dist`, `npm run test:e2e`, `npm audit --omit=dev --audit-level=high`, then upload and deploy `dist/`.
  - `VITE_GOOGLE_CLIENT_ID: ${{ vars.VITE_GOOGLE_CLIENT_ID }}` in the build step's environment.
- [ ] `dependabot.yml`: weekly updates for `npm` and `github-actions`. `404.html`: gati-chitra's, adapted to Mudrak (a link back to `./`).
- [ ] Switch every existing e2e spec to `import { test, expect } from '../support/csp'`.
- [ ] Checks (all five). Record, then commit: `build: CSP, dist checks, shell service worker and deploy workflow [M1-T12]`

**Done when:** `npm run check:dist` passes; the e2e suite passes with the CSP fixture; the workflow references only SHA-pinned actions; the shell precache holds no WASM or font file.

---

### M1-T13: M1 release

**Tier:** 2 · **Depends on:** all M1 tasks · **Read:** spec §13, §17 (M1 gates); this file's Review focus

**Files:**
- Create: `tests/e2e/perf.spec.ts`
- Modify: `package.json` (version `0.1.0`), `DECISIONS.md`, `handoff.md`

**Steps:**
- [ ] Brief.
- [ ] Write `perf.spec.ts` in Chromium, with a warm cache (load once, then measure on a reload):
  - `editor ready under 1000 ms`;
  - `first preview under 4000 ms`.
  Measure with `performance.now()` marks set by `main.ts`: `mudrak:editor-ready` and `mudrak:first-preview`.
- [ ] Run the whole suite under the deployed base path: `BASE_PATH=/Mudrak/ npm run test:e2e` (all five projects). Fix any failures with `systematic-debugging`.
- [ ] Check every item in this file's Review focus. Each has a passing test; name it in `handoff.md`.
- [ ] Update the D3 line in `DECISIONS.md`. Either `M1-T13: D3 confirmed, 0.8.0-rc4 passes all M1 gates`, or switch to 0.7.0: change `ENGINE`, the three packages, `FONT_FILES` (assets tag `v0.14.2`), re-run M1-T06's `fonts:fetch --update` and `fonts:manifest`, and say why.
- [ ] Record the perf medians in `DECISIONS.md`. If a budget is flaky, set it to 1.5× the median (spec §13).
- [ ] Ask a model from a different family for a cross-review of the whole milestone (index prompt 2.5.1). Fix the findings (prompt 2.5.2).
- [ ] Set the version to `0.1.0`. Commit: `release: v0.1.0 foundation and engine [M1-T13]`. Tag it locally: `git tag v0.1.0`.
- [ ] Stop. In your reply, list the owner's manual checks:
  - (a) merge `m1-foundation` into `main` and push with tags;
  - (b) Settings → Pages → Source is GitHub Actions;
  - (c) after the deploy, open `https://ucorz.github.io/Mudrak/` in Chrome, Safari and Firefox, and confirm the template compiles and the PDF exports.

**Done when:** every M1 gate in spec §17 is checked; the tag exists; the report is given.
