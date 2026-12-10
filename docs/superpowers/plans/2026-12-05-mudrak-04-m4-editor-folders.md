# Mudrak M4 (v0.4): Editor Power and Local Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax. Without skills, follow AGENTS.md §4. Read `AGENTS.md` and the index first.

**Goal:** Autocomplete, snippets, symbols, outline, command palette, quick open, find in project, formatter, PNG and SVG export, Present mode, share links, live local folders in Chromium and OS file handlers.

**Architecture:** Each feature is a small, lazily loaded module in `src/app` with its logic in pure, tested functions (`src/core` or a pure file next to the feature). Live folders add a second `ProjectStore` implementation behind a router, so the rest of the app doesn't change.

**Tech stack:** index §3.1. New in M4: `@typstyle/typstyle-wasm-bundler` (M4-T05) and `@types/wicg-file-system-access` (M4-T09).

**Spec:** §6.8, §7.2 (file handler, share link), §7.5, §9.1, §9.2, §9.4, §9.6, §10 (Explorer, Preview), §14.

**Branch:** `m4-editor-folders`. **Tag at the end:** `v0.4.0`.

## Global constraints

Index §3 applies to every task. M4 adds three rules:
- Every M4 feature loads lazily (dynamic `import()`), so the initial JS budget doesn't move. `check:dist` proves it.
- Each M4 task that runs after M4-T04 registers its feature as a palette command with `registerCommand`. M4-T11 adds any command still missing.
- Each new shortcut gets a row in the Help dialog's table (`src/app/shortcuts-help.ts`, created in M4-T05). Tasks that run before M4-T05 leave that to M4-T05.

## Review focus

1. **Hostile share link:** an oversized or corrupt `#share=` payload is rejected quickly, and inflation stops at 1 MiB (M4-T08 test `rejects oversized share payloads`).
2. **Live folder changed on disk and here:** the conflict dialog opens instead of a silent overwrite (M4-T09 test `conflict when both changed`).
3. **Formatter on broken code:** a clear message, and the text is unchanged (M4-T05 test `format failure keeps the text`).
4. **Huge page export:** PNG export clamps the scale so the canvas stays inside browser limits (M4-T06 test `clamps the scale for huge pages`).
5. **Quick open in a big project:** an exact file name ranks first (M4-T04 test `quick open ranks exact names first`).

---

### M4-T01: Autocomplete and snippets

**Tier:** 2 · **Depends on:** M3 · **Read:** spec §9.1 (Should items)

**Files:**
- Create: `src/app/editor/complete-context.ts`, `src/app/editor/complete-context.test.ts`, `src/app/editor/completions.ts`, `src/app/editor/snippets.ts`, `tests/e2e/autocomplete.spec.ts`
- Modify: `src/app/editor/editor.ts`

**Interfaces:**
```ts
// src/app/editor/complete-context.ts (pure)
export type PathFn = 'image' | 'include' | 'import' | 'read' | 'bibliography';
export type CompletionCtx =
  | { kind: 'path'; from: number; prefix: string; fn: PathFn }
  | { kind: 'package'; from: number; prefix: string }
  | { kind: 'sym'; from: number; prefix: string }
  | { kind: 'none' };
export function completionContextAt(lineText: string, col: number, lineStart: number): CompletionCtx;
export function pathCandidates(prefix: string, files: string[], fromFile: string, fn: PathFn): string[];
export const PATH_EXT: Record<PathFn, readonly string[] | null>;   // null = any extension
// src/app/editor/completions.ts
export function typstCompletions(deps: { files(): string[]; currentFile(): string; packageSpecs(): Promise<string[]>; symbols?(): Promise<[string, string][]> }): CompletionSource;
```
`PATH_EXT`: `image` → `png jpg jpeg gif svg webp pdf`; `include` and `import` → `typ`; `bibliography` → `bib yml yaml`; `read` → `null`.

**Steps:**
- [x] Brief.
- [x] Write the failing tests in `complete-context.test.ts`:
  - `completionContextAt('#image("im', 10, 0)` is `{ kind: 'path', from: 8, prefix: 'im', fn: 'image' }`;
  - `completionContextAt('#include "ch', 12, 50)` is `{ kind: 'path', from: 60, prefix: 'ch', fn: 'include' }`;
  - `completionContextAt('#import "@preview/ce', 20, 100)` is `{ kind: 'package', from: 109, prefix: '@preview/ce' }`;
  - `completionContextAt('$ sym.arr', 9, 0)` is `{ kind: 'sym', from: 6, prefix: 'arr' }`;
  - `completionContextAt('hello', 5, 0)` is `{ kind: 'none' }`;
  - with `files = ['main.typ', 'chapters/a.typ', 'chapters/b.typ', 'images/x.png', 'refs.bib']`:
    - `pathCandidates('', files, 'main.typ', 'image')` is `['images/x.png']`;
    - `pathCandidates('ch', files, 'main.typ', 'include')` is `['chapters/a.typ', 'chapters/b.typ']`;
    - `pathCandidates('', files, 'chapters/a.typ', 'include')` is `['b.typ']` (relative to the file's folder, never the file itself);
    - `pathCandidates('/', files, 'chapters/a.typ', 'image')` is `['/images/x.png']`;
    - `pathCandidates('', files, 'main.typ', 'bibliography')` is `['refs.bib']`.
- [x] Run them and see them fail.
- [x] Implement. Context rules, checked on the text before the cursor on the current line:
  1. `/#?import\s+"(@preview\/[^"]*)$/` gives `package`;
  2. `/\b(image|read|bibliography)\(\s*"([^"]*)$/` and `/#?(include|import)\s+"([^"]*)$/` give `path`;
  3. `/\bsym\.([A-Za-z0-9.]*)$/` gives `sym`;
  4. anything else gives `none`.

  `from` is the absolute position where the prefix starts. Path candidates: with a leading `/`, every matching project path with `/` in front; otherwise paths under the current file's folder, relative to it. Sorted A–Z.
- [x] `completions.ts`: one CodeMirror `CompletionSource` that uses the context. Package options come from cached packages (`PackageCache.list()`, as `specString`) and specs already used in the project. Symbol options are left to M4-T02 (`symbols` is optional here).
- [x] `snippets.ts`, offered when the context is `none` and the word before the cursor starts a label (use `snippetCompletion` from `@codemirror/autocomplete`):
  - `heading`: `= ${title}`
  - `figure`: `#figure(\n  image("${path}"),\n  caption: [${caption}],\n) <${label}>`
  - `table`: `#table(\n  columns: ${2},\n  [${a}], [${b}],\n)`
  - `equation`: `$ ${x} $`
  - `import`: `#import "${path}": ${items}`
  - `show rule`: `#show ${selector}: it => ${it}`
- [x] Write `autocomplete.spec.ts`:
  - `completes image paths`: in the multi-file fixture project, type `#image("` in `main.typ`; the completion list shows `images/fig.svg` and `images/photo.png`; Enter inserts the first.
  - `completes a snippet`: type `fig`, choose `figure`; the editor contains `#figure(`.
- [x] Checks (all five). Record, then commit: `feat(editor): path, package and snippet autocomplete [M4-T01]`

**Done when:** the tests pass.

---

### M4-T02: Symbols

**Tier:** 2 · **Depends on:** M4-T01 · **Read:** spec §9.2 (symbol picker)

**Files:**
- Create: `scripts/symbols.mjs`, `scripts/symbols.test.ts`, `src/app/editor/symbols.json` (generated), `src/app/editor/symbol-insert.ts`, `src/app/editor/symbol-insert.test.ts`, `src/app/dialogs/symbols.ts`, `tests/e2e/symbols.spec.ts`, `public/LICENSES/codex-Apache-2.0.txt`
- Modify: `src/app/editor/completions.ts` (symbol options), `package.json` (script `symbols`)

**Interfaces:**
```ts
// scripts/symbols.mjs
export function parseSymTxt(text: string): [string, string][];   // [name, value], source order
// src/app/editor/symbol-insert.ts
export function symbolInsertText(lineBefore: string, name: string): string;
// src/app/dialogs/symbols.ts
export function openSymbolPicker(insert: (text: string) => void): Promise<void>;   // dialog-symbols
```

**Steps:**
- [x] Brief.
- [x] Find the symbol data for the engine's Typst version. Download `https://raw.githubusercontent.com/typst/typst/v${ENGINE.typstVersion}/Cargo.lock` and read the `codex` version (for Typst 0.15.1 it is `0.3.0`). The data is `https://raw.githubusercontent.com/typst/codex/v<codex version>/src/modules/sym.txt`. Record both in `DECISIONS.md`. `scripts/symbols.mjs` does these downloads; CI never runs it.
- [x] `parseSymTxt` rules (the format of codex 0.3.0):
  1. Skip empty lines and lines whose trimmed text starts with `//`. Remove a trailing comment: whitespace followed by `//` to the end of the line.
  2. A line `@deprecated: …` marks the next symbol line as deprecated. Deprecated symbols are left out. A deprecation before a base symbol also drops all its variants.
  3. A line ending in `{` opens a submodule; its name becomes a prefix (`gender {` gives `gender.`). A line `}` closes it.
  4. A line whose trimmed text starts with `.` is a variant: its name is the current base name plus that text (`.r` under `arrow` gives `arrow.r`). Any other line starts a new base symbol: `<name>` or `<name> <value>`.
  5. Only entries with a value are output.
  6. Values: `\u{HEX}` becomes that code point; `\vs{text}` becomes U+FE0E; `\vs{emoji}` becomes U+FE0F; `\vs{N}` becomes U+FE00 + N − 1.
- [x] Write the failing tests:
  - `scripts/symbols.test.ts`, on the generated `src/app/editor/symbols.json`:
    - it has exactly 1,189 entries;
    - it contains `['arrow.r', '→']`, `['alpha', 'α']`, `['paren.r', ')']`, `['brace.r', '}']`, `['space.nobreak', ' ']`, `['gt.closed', '⊳']`, `['gender.female', '♀︎']`, `['control.dc.one', '␑']`, `['slash', '/']` and `['infinity', '∞']`;
    - no entry is named `gt.tri`, `join`, `join.r` or `paren`;
    - every name matches `/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)*$/`, and no name repeats.
  - `symbol-insert.test.ts`: `symbolInsertText('Text ', 'arrow.r')` is `'#sym.arrow.r'`; `symbolInsertText('$ a ', 'arrow.r')` is `'sym.arrow.r'`; `symbolInsertText('#', 'arrow.r')` is `'sym.arrow.r'`; `symbolInsertText('$a$ and ', 'alpha')` is `'#sym.alpha'`.
  - `symbols.spec.ts`:
    - `sym completions`: type `$ sym.arrow.` and the list contains `arrow.r` with its glyph.
    - `symbol picker inserts`: open `dialog-symbols` (palette command "Insert symbol…" if M4-T04 is done, else the editor corner-strip button), search `infinity`, click it; the editor contains `#sym.infinity`.
- [x] Run `npm run symbols` to generate `symbols.json`, then run the tests and see them pass. (`symbolInsertText`: inside math, meaning an odd count of `$` not preceded by `\`, or right after `#`, insert `sym.<name>`; otherwise `#sym.<name>`.)
- [x] Copy the Apache-2.0 licence text for codex to `public/LICENSES/codex-Apache-2.0.txt`. `symbols.json` loads only through dynamic `import()`.
- [x] Checks (all five). Record, then commit: `feat(editor): symbol data, sym completions and symbol picker [M4-T02]`

**Done when:** the tests pass; `symbols.json` is in a lazy chunk.

---

### M4-T03: Outline

**Tier:** 2 · **Depends on:** M3 · **Read:** spec §9.2 (Outline tab), §10 (Explorer toggle)

**Files:**
- Create: `src/core/outline.ts`, `src/core/outline.test.ts`, `src/app/explorer/outline-view.ts`, `tests/e2e/outline.spec.ts`
- Modify: `src/app/explorer/explorer.ts`

**Interfaces:**
```ts
export interface Heading { level: number; text: string; path: string; line: number }   // line is 1-based
export function extractHeadings(text: string, path: string): Heading[];
export function resolveRelative(fromPath: string, target: string): string | null;   // null when it leaves the project root
export function includeTargets(text: string, fromPath: string): string[];
export function buildOutline(mainFile: string, read: (path: string) => string | undefined): Heading[];  // depth-first through #include, each file once
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `extractHeadings('= Intro\nText\n== Method <m>\n```\n= not a heading\n```\n// = comment\n#heading(level: 3)[Deep]', 'main.typ')` gives `[{ level: 1, text: 'Intro', path: 'main.typ', line: 1 }, { level: 2, text: 'Method', path: 'main.typ', line: 3 }, { level: 3, text: 'Deep', path: 'main.typ', line: 8 }]`;
  - lines inside `/* … */` are skipped;
  - `resolveRelative('x/main.typ', 'chapters/a.typ')` is `'x/chapters/a.typ'`; `resolveRelative('x/main.typ', '/b.typ')` is `'b.typ'`; `resolveRelative('x/main.typ', '../y.typ')` is `'y.typ'`; `resolveRelative('main.typ', '../y.typ')` is `null`;
  - `includeTargets('#include "chapters/a.typ"\n#include "/b.typ"', 'x/main.typ')` is `['x/chapters/a.typ', 'b.typ']`;
  - `buildOutline`: `main.typ` includes `a.typ` and `b.typ`, and `a.typ` includes `main.typ`; the result lists main's headings, then a's, then b's, and ends.
- [x] Run them and see them fail. Implement. Headings: a line matching `/^\s*(=+)\s+(.+?)\s*(<[\w:.-]+>)?\s*$/`, or `#heading(` with an optional `level: N` and a `[text]` body (level 1 by default).
- [x] Outline view: `explorer-mode-outline` shows the headings indented by level. Clicking one opens the file in a tab and moves the cursor to the line. The outline rebuilds after each compile, from the texts in memory.
- [x] `outline.spec.ts`: `outline lists headings across includes` (Thesis template: chapter headings appear in order); `clicking a heading jumps to it` (`status-cursor` shows its line).
- [x] Checks (all five). Record, then commit: `feat(explorer): outline from headings across includes [M4-T03]`

**Done when:** the tests pass.

---

### M4-T04: Palette, quick open and find in project

**Tier:** 2 · **Depends on:** M3 · **Read:** spec §9.2, §9.6, §12.2 item 8 ("Copy diagnostic info")

**Files:**
- Create: `src/core/fuzzy.ts`, `src/core/fuzzy.test.ts`, `src/core/search.ts`, `src/core/search.test.ts`, `src/app/commands.ts`, `src/app/diagnostic-info.ts`, `src/app/diagnostic-info.test.ts`, `src/app/dialogs/palette.ts`, `tests/e2e/palette.spec.ts`
- Modify: `src/app/main.ts`

**Interfaces:**
```ts
// src/core/fuzzy.ts
export function fuzzyScore(query: string, target: string): number | null;   // null = no match
// src/core/search.ts
export interface SearchHit { path: string; line: number; col: number; preview: string }   // 1-based
export function searchProject(files: { path: string; text: string }[], query: string, opts?: { caseSensitive?: boolean; maxHits?: number }): SearchHit[];
// src/app/commands.ts
export interface Command { id: string; title: string; shortcut?: string; run(): void | Promise<void> }
export function registerCommand(c: Command): void;   // a repeated id replaces the earlier command
export function listCommands(): Command[];
// src/app/diagnostic-info.ts
export function diagnosticInfo(i: { appVersion: string; typstVersion: string; tsVersion: string; userAgent: string; lastError?: string }): string;
// src/app/dialogs/palette.ts
export function openPalette(mode: 'commands' | 'files' | 'search'): void;   // dialog-palette
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `fuzzy.test.ts`. The algorithm, case-insensitive and greedy from the left: for each query character, find its next occurrence at index `i`; add 1, plus 5 if `i` directly follows the previous match, plus 3 if `i` is 0 or follows one of `/ . _ -` or a space; no occurrence gives `null`.
    - `fuzzyScore('main', 'main.typ')` is `22`;
    - `fuzzyScore('main', 'chapters/domain.typ')` is `19`;
    - `fuzzyScore('xyz', 'main.typ')` is `null`;
    - `fuzzyScore('', 'anything')` is `0`.
  - `search.test.ts`: in `[{ path: 'a.typ', text: 'Lorem ipsum\nlorem' }]`, the query `lorem` gives hits at 1:1 and 2:1; with `caseSensitive: true`, only 2:1; `maxHits: 1` gives one hit; the preview is the line trimmed to at most 120 characters.
  - `diagnostic-info.test.ts`: the output has one line per field, `Mudrak 0.4.0`, `Typst 0.15.1`, `typst.ts 0.8.0-rc4`, the user agent and `Last error: none` when `lastError` is missing. It never contains the word `token`.
  - `palette.spec.ts`:
    - `command palette runs a command`: Mod+Shift+P, type `pdf`, Enter; a PDF download starts.
    - `quick open ranks exact names first`: in a project with `main.typ` and `chapters/domain.typ`, Mod+P, type `main`; the first result is `main.typ`; Enter opens it.
    - `find in project lists hits`: Mod+Shift+F, type `lorem`; results are grouped by file; clicking one moves `status-cursor` to its line.
    - `F1 opens the palette`.
- [x] Run them and see them fail.
- [x] Implement:
  - The palette dialog (`dialog-palette`): one input, a result list with `role="listbox"`, Up and Down to move, Enter to run, Esc to close. Commands are ranked by `fuzzyScore` on their title; files by `fuzzyScore` on their path; search mode debounces 150 ms and calls `searchProject`.
  - Shortcuts: Mod+Shift+P and F1 (commands), Mod+P (files), Mod+Shift+F (search).
  - Register these commands: Compile now, Export PDF, Export project as zip, New file, New folder, Import files…, Import folder…, Import zip…, Templates…, Settings…, Storage…, Trash…, History of this file…, Toggle Explorer, Make available offline, Copy diagnostic info, and (if M4-T02 is done) Insert symbol…
  - Copy diagnostic info writes `diagnosticInfo(…)` to the clipboard. `lastError` is the last message shown through `MSG.engineFailed`, `MSG.compileTimeout` or a caught error.
- [x] Checks (all five). Record, then commit: `feat(app): command palette, quick open and find in project [M4-T04]`

**Done when:** the tests pass; the palette loads lazily.

---

### M4-T05: Formatter, editor settings, shortcuts and Help

**Tier:** 2 · **Depends on:** M3 · **Read:** spec §9.1 (formatter, spellcheck, bold and italic), §9.6; index §5

**Files:**
- Create: `src/app/editor/formatter.ts`, `src/types/typstyle.d.ts`, `src/app/editor/wrap-marks.ts`, `src/app/editor/wrap-marks.test.ts`, `src/app/shortcuts-help.ts`, `src/app/help.ts` (port), `tests/e2e/format.spec.ts`, `tests/e2e/help.spec.ts`
- Modify: `package.json` (`@typstyle/typstyle-wasm-bundler@0.15.3`), `src/app/editor/editor.ts`, `src/app/chrome.ts` (show `#btn-help`), `src/app/main.ts`, `src/core/messages.ts` (one key)

**Interfaces:**
```ts
// src/app/editor/formatter.ts
export function loadFormatter(): Promise<(text: string) => string>;   // lazy; the same promise on every call
// src/app/editor/wrap-marks.ts
export function toggleMarks(doc: string, from: number, to: number, mark: '*' | '_'): { from: number; to: number; insert: string; selFrom: number; selTo: number };
// src/app/shortcuts-help.ts
export const SHORTCUT_HELP: readonly { keys: string; action: string }[];
```
New message: `formatFailed: "Couldn't format this file. Fix the errors first."`

**Steps:**
- [x] Brief.
- [x] Install `@typstyle/typstyle-wasm-bundler@0.15.3`. Its entry file imports the `.wasm` as an ES module, which Vite doesn't support without a plugin. Don't import the entry. Instead:
  ```ts
  import wasmUrl from '@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.wasm?url';
  const glue = await import('@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.js');
  const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl), { './typstyle_wasm_bg.js': glue });
  glue.__wbg_set_wasm(instance.exports);
  (instance.exports.__wbindgen_start as () => void)();
  // then glue.format(text, { tab_spaces: 2, max_width: 100 })
  ```
  `src/types/typstyle.d.ts` declares the module `@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.js` with `__wbg_set_wasm(exports: WebAssembly.Exports): void` and `format(text: string, config: { tab_spaces?: number; max_width?: number }): string`. Check these names in `node_modules` first (AGENTS.md §9.7) and record the approach in `DECISIONS.md`.
- [x] Write the failing tests:
  - `wrap-marks.test.ts`:
    - `toggleMarks('hello world', 6, 11, '*')` is `{ from: 6, to: 11, insert: '*world*', selFrom: 7, selTo: 12 }`;
    - `toggleMarks('hello *world*', 7, 12, '*')` removes the marks: `{ from: 6, to: 13, insert: 'world', selFrom: 6, selTo: 11 }`;
    - an empty selection `toggleMarks('ab', 1, 1, '_')` is `{ from: 1, to: 1, insert: '__', selFrom: 2, selTo: 2 }`.
  - `format.spec.ts`:
    - `formats the document`: set `#let   x=1` in the editor, press Alt+Shift+F; the text becomes `#let x = 1` (a trailing newline is allowed).
    - `format failure keeps the text`: set `#let x = (`, wait for its compile error, and press Alt+Shift+F; the text is unchanged and `dock-message` shows `MSG.formatFailed`.
    - `bold and italic shortcuts`: select a word, press Mod+B; it's wrapped in `*`.
    - `spellcheck setting`: turn on Settings → Editor → Spellcheck; `.cm-content` has `spellcheck="true"`; it persists after a reload.
  - `help.spec.ts`: `#btn-help` is visible and opens `dialog-help`; pressing `?` outside the editor opens it too; the table lists `Mod+Shift+E` and `Alt/Option+Shift+F`; axe is clean with it open.
- [x] Run them and see them fail.
- [x] Implement:
  - Format (Alt/Option+Shift+F, `btn-format`, palette "Format document"): if the last compile reported an error in this file, or `format` throws, show `MSG.formatFailed` and change nothing. Otherwise replace the whole document in one transaction, then put the cursor back at the same line and column, clamped.
  - Mod+B and Mod+I run `toggleMarks` with `*` and `_`.
  - Settings → Editor section: Spellcheck (`SETTINGS_KEYS.spellcheck`, off by default, through a CodeMirror compartment with `EditorView.contentAttributes`) and Font size (12–20 px, default 14, `SETTINGS_KEYS.fontSize`, through the CSS variable `--editor-font-size`).
  - Help: port gati-chitra's `help.ts` layout. `SHORTCUT_HELP` holds every row of spec §9.6, plus `Mod+Shift+F` (Find in project). Unhide `#btn-help`.
- [x] Checks (all five). Record, then commit: `feat(editor): formatter, spellcheck toggle and emphasis shortcuts [M4-T05]`

**Done when:** the tests pass; the formatter's JS and WASM load only on first use.

---

### M4-T06: PNG and SVG export

**Tier:** 2 · **Depends on:** M3 · **Read:** spec §6.8 (PNG and SVG rows), §12.2 item 3

**Files:**
- Create: `src/app/export-images.ts`, `src/app/export-images.test.ts`, `tests/e2e/export-images.spec.ts`
- Modify: `src/app/dialogs/export.ts` (add `export-png` and `export-svg`)

**Interfaces:**
```ts
export function pageFileName(slug: string, index: number, total: number, ext: 'png' | 'svg'): string;   // 0-based index, zero-padded to the digits of total (at least 2)
export function clampScale(widthPt: number, heightPt: number, scale: number): number;   // keeps each side ≤ 16384 px and the area ≤ 268,435,456 px
export function rasterizeSvg(svg: string, widthPt: number, heightPt: number, scale: number): Promise<Blob>;   // image/png
export function exportPages(opts: { format: 'png' | 'svg'; scale: 1 | 2 | 3; pages: number[]; slug: string; sizes: PageSize[] }, deps: { engine: Pick<EngineClient, 'renderPages'>; zip: Pick<ZipClient, 'create'> }): Promise<{ name: string; blob: Blob }>;
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `export-images.test.ts`:
    - `pageFileName('academic-paper', 0, 12, 'png')` is `'academic-paper-p01.png'`; `pageFileName('academic-paper', 9, 120, 'svg')` is `'academic-paper-p010.svg'`;
    - `clampScale(595.28, 841.89, 2)` is `2`;
    - `clamps the scale for huge pages`: `clampScale(14400, 14400, 3)` returns a scale where `14400 * PREVIEW.pxPerPt * s` is at most 16384.
  - `export-images.spec.ts`:
    - `exports the current page as PNG`: choose `export-png` at 2×, current page; the download is `academic-paper-p01.png`; it starts with the PNG signature; the width in its IHDR chunk is within 1 of `Math.round(595.28 * PREVIEW.pxPerPt * 2)`.
    - `exports all pages as SVG in a zip`: choose `export-svg`, all pages; the download is `academic-paper-svg.zip`; unzipped with fflate it holds one `.svg` per page; none contains `<script`.
- [x] Run them and see them fail.
- [x] Implement. SVG comes from `engine.renderPages` (already `js: false`). PNG: put the SVG in a `Blob` of type `image/svg+xml`, load it into an `Image` from an object URL, draw it on a canvas sized `Math.round(widthPt * PREVIEW.pxPerPt * scale)` × the same for the height, take `canvas.toBlob('image/png')`, and revoke the URL. typst.ts stays in the worker. One page gives one file; several pages give `<slug>-png.zip` or `<slug>-svg.zip` through the zip worker. Downloads use `downloadBlob`.
- [x] Record in `DECISIONS.md` that PNG is rasterised from the worker's SVG on the page, which spec v3.0 §6.8 describes.
- [x] Checks (all five). Record, then commit: `feat(export): PNG and SVG page export [M4-T06]`

**Done when:** the tests pass.

---

### M4-T07: Present mode and inverted pages

**Tier:** 1 · **Depends on:** M3 · **Read:** spec §6.7 (dark mode), §9.4 (Present mode)

**Files:**
- Create: `src/app/preview/present.ts` (port of gati-chitra's pattern), `src/app/preview/present.css`, `src/app/preview/present-nav.ts`, `src/app/preview/present-nav.test.ts`, `tests/e2e/present.spec.ts`
- Modify: `src/app/preview/preview.ts` (`btn-present`, `btn-invert`)

**Interfaces:**
```ts
export function nextPresentPage(current: number, key: string, total: number): number;   // ArrowRight, ArrowDown, PageDown, ' ' → +1; ArrowLeft, ArrowUp, PageUp → −1; Home → 0; End → total − 1; clamped
export function openPresent(engine: Pick<EngineClient, 'renderPages'>, sizes: PageSize[], start: number): () => void;   // returns close
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `present-nav.test.ts`: `nextPresentPage(0, 'ArrowRight', 3)` is 1; `nextPresentPage(2, ' ', 3)` is 2; `nextPresentPage(1, 'PageUp', 3)` is 0; `nextPresentPage(1, 'End', 3)` is 2; an unknown key returns the current page.
  - `present.spec.ts`: with the Slides template, `btn-present` opens a full-screen overlay showing page 1; ArrowRight shows page 2; Esc closes it. `btn-invert` toggles the class `pages-inverted` on `preview`, and the choice survives a reload.
- [x] Run them and see them fail. Implement. The overlay asks for full screen and still works if `requestFullscreen` rejects. It renders the current page, and the next one ahead of time, through `renderPages`. Inverted pages use `filter: invert(1) hue-rotate(180deg)` on page elements, stored under `SETTINGS_KEYS.invert`. Register the commands "Present" and "Invert pages" if M4-T04 is done.
- [x] Checks (all five). Record, then commit: `feat(preview): present mode and inverted pages [M4-T07]`

**Done when:** the tests pass.

---

### M4-T08: Share links

**Tier:** 2 · **Depends on:** M3 · **Read:** spec §9.4, §12.4 (share links row), §14 (`shareMaxChars`, `shareMaxBytes`)

**Files:**
- Create: `src/core/share.ts`, `src/core/share.test.ts`, `src/app/share-ui.ts`, `tests/e2e/share.spec.ts`
- Modify: `src/app/main.ts`, `src/app/project-loader.ts`, `src/core/messages.ts` (three keys)

**Interfaces:**
```ts
export class ShareError extends Error { constructor(readonly reason: 'too-long' | 'too-large' | 'invalid') }
export function encodeShare(text: string): Promise<string>;      // base64url without padding of deflate-raw(UTF-8)
export function decodeShare(payload: string): Promise<string>;   // throws ShareError
export function readShareHash(hash: string): string | null;      // '#share=abc' → 'abc'
export function shareUrl(pageUrl: string, payload: string): string;   // page URL without its hash, plus '#share=' + payload
```
New messages:
- `shareCopied: 'Share link copied.'`
- `shareTooLong: 'This document is too long for a share link. Export it as a zip instead.'`
- `shareMultiFile: 'Share links work for single-file projects. Export this project as a zip instead.'`
- `shareInvalid: "This share link is damaged or too large, so it wasn't opened."`

**Steps:**
- [x] Brief.
- [x] Write the failing tests (`share.test.ts`; Node has `CompressionStream` with `deflate-raw`):
  - round trip for `= Hello` and for `नमस्ते 😀`;
  - the payload matches `/^[A-Za-z0-9_-]+$/`;
  - `rejects oversized share payloads`: a payload of 32,001 characters fails with `too-long` before any decoding; a payload made in the test by deflating 2 MiB of `a` with `CompressionStream('deflate-raw')` and base64url-encoding it (short, but it inflates past 1 MiB) fails with `too-large`, and decoding stops reading once it passes `LIMITS.shareMaxBytes`;
  - `'!!!'` fails with `invalid`;
  - `readShareHash('#share=abc')` is `'abc'`; `readShareHash('#other')` is `null`;
  - `shareUrl('https://ucorz.github.io/Mudrak/#x', 'abc')` is `'https://ucorz.github.io/Mudrak/#share=abc'`.
- [x] Run them and see them fail. Implement. Decoding checks the length first, then base64url, then inflates with `DecompressionStream('deflate-raw')` while counting bytes, then decodes UTF-8 with `fatal: true`.
- [x] `share-ui.ts`: `btn-share` in the dock copies `shareUrl(…)` for a single-file project and shows `MSG.shareCopied`; it shows `MSG.shareMultiFile` or `MSG.shareTooLong` otherwise. On startup, if the hash holds `#share=`, decode it and create a project named "Shared document" (origin `'link'`, sync off) with the text as `main.typ`, then clear the hash with `history.replaceState`. On `ShareError`, show `MSG.shareInvalid` and open the last project instead. Register the command "Copy share link" if M4-T04 is done.
- [x] Write `share.spec.ts` (Chromium, with clipboard permissions): copy a link from a one-file project; open it in a new page; a project "Shared document" opens with the same text; the address bar has no hash afterwards. Also `damaged link shows a message`: open `./#share=!!!` and see `MSG.shareInvalid`.
- [x] Checks (all five). Record, then commit: `feat(share): share links for single-file documents [M4-T08]`

**Done when:** the tests pass; shared projects are never synced.

---

### M4-T09: Live local folders

**Tier:** 3 · **Depends on:** M3 · **Read:** spec §7.5, §7.6, §11.4 (conflict dialog), §15; index §4; M2-T05's card (validation)

**Files:**
- Create: `src/storage/folder-scan.ts`, `src/storage/folder-scan.test.ts`, `src/storage/folder-store.ts`, `src/storage/store-router.ts`, `src/storage/store-router.test.ts`, `src/app/folder-projects.ts`, `src/app/dialogs/conflicts.ts`, `tests/e2e/live-folder.spec.ts`
- Modify: `package.json` (`@types/wicg-file-system-access@2023.10.7` as a dev dependency), `src/app/explorer/explorer.ts` (`menu-open-folder`), `src/app/test-hook.ts`, `src/app/main.ts`, `src/core/messages.ts` (two keys)

**Interfaces:**
```ts
// src/storage/folder-scan.ts (pure)
export interface ScanInfo { size: number; lastModified: number }
export function diffScan(known: Map<string, ScanInfo>, scanned: Map<string, ScanInfo>): { added: string[]; removed: string[]; changed: string[] };   // each sorted
export function externalChangeAction(i: { changedOnDisk: boolean; localDirty: boolean }): 'none' | 'reload' | 'conflict';
// src/storage/folder-store.ts
export type FileMethods = Pick<ProjectStore, 'listFiles' | 'readFile' | 'writeText' | 'writeBinary' | 'writeMany' | 'createFolder' | 'listFolders' | 'renamePath' | 'trashPath' | 'restorePath' | 'listTrashedFiles'>;
export interface FolderStore extends FileMethods {
  scan(): Promise<{ added: string[]; removed: string[]; changed: string[] }>;   // updates the metadata
  isChangedOnDisk(path: string): Promise<boolean>;
}
export function createFolderStore(projectId: ProjectId, root: FileSystemDirectoryHandle, db: IDBPDatabase<MudrakSchema>): FolderStore;
// src/storage/store-router.ts
export function createStoreRouter(idb: ProjectStore, folderFor: (projectId: ProjectId) => FileMethods | null): ProjectStore;
// src/app/dialogs/conflicts.ts
export interface ConflictItem {
  path: string; kind: 'content' | 'deleted-here' | 'deleted-other';
  localText?: string; otherText?: string; localBlob?: Blob; otherBlob?: Blob;
  localSize?: number; otherSize?: number; localTime?: number; otherTime?: number;
}
export type ConflictChoice = 'keep-local' | 'keep-other' | 'keep-both';
export function openConflictDialog(items: ConflictItem[], opts: { otherLabel: 'Drive' | 'disk' }): Promise<Map<string, ConflictChoice>>;   // dialog-conflicts
```
New messages:
- `folderPermission: 'Mudrak needs permission to open this folder again. Click to allow.'`
- `folderGone: "This folder can't be found. It may have been moved or deleted."`

**Steps:**
- [x] Brief and scratch plan (a tier-3 task).
- [x] Write the failing unit tests:
  - `folder-scan.test.ts`:
    - `diffScan` with known `{a: (1, 1), b: (1, 1)}` and scanned `{a: (1, 1), b: (2, 5), c: (1, 1)}` gives `{ added: ['c'], removed: [], changed: ['b'] }`; a missing `a` lands in `removed`;
    - `externalChangeAction`: `{ changedOnDisk: false }` gives `none`; `{ changedOnDisk: true, localDirty: false }` gives `reload`; `{ changedOnDisk: true, localDirty: true }` gives `conflict`.
  - `store-router.test.ts` (fake stores record calls): for a project whose `folderFor` returns methods, `writeText`, `listFiles` and `renamePath` go to the folder methods; project methods (`listProjects`, `createProject`, `updateProject`) and every call for other projects go to the IndexedDB store.
- [x] Run them and see them fail. Implement them.
- [x] Implement `FolderStore`:
  - The disk holds the content. IndexedDB holds the metadata as `FileEntry` records with neither `text` nor `blob`, so file ids survive renames. It also holds trashed copies (with content) and the known `size` and `lastModified` per path, under the `kv` key `folderScan:<projectId>`.
  - `scan()` walks the folder with the same rules as import: `isIgnoredPath`, `checkPath` and the size limits. Skipped paths aren't shown.
  - `readFile` reads from disk and classifies with `classifyFile`. `writeText` and `writeBinary` write with `createWritable()`, then update `size`, `sha256`, `updatedAt` and the known scan info.
  - `renamePath` copies, then removes the old entry. `trashPath` copies the content into an IndexedDB trash record, then removes the file from disk. `restorePath` writes it back.
- [x] Open flow (`src/app/folder-projects.ts`, Chromium only, shown when `'showDirectoryPicker' in window`):
  - `menu-open-folder` calls `showDirectoryPicker({ mode: 'readwrite' })`, stores the handle in the `handles` store, and creates a project with `storage: 'folder'`, `origin: 'folder'` and `folderHandleKey`.
  - On reopen, `queryPermission({ mode: 'readwrite' })`; if it isn't `'granted'`, show `MSG.folderPermission` with a button that calls `requestPermission` from the click.
  - While the project is open: scan on window focus, and every `TIMING.folderPollMs` while the page is visible. For each changed file, apply `externalChangeAction`: reload the tab, or open the conflict dialog with `otherLabel: 'disk'`. Before each write, `isChangedOnDisk` decides whether to write or open the conflict dialog.
- [x] The conflict dialog (`dialog-conflicts`, generic, reused in M5-T07): one row per item. Text items get a read-only side-by-side diff (`@codemirror/merge`, lazy). Other items show size and date. Each row has Keep local, Keep <otherLabel> version, Keep both; plus "Apply to all".
- [x] Test hook: in e2e mode only, `window.__mudrak.openFolderForTest(handle)` opens a folder project from any directory handle (the tests use an OPFS directory as a stand-in, since Playwright can't drive the folder picker).
- [x] Write `live-folder.spec.ts`:
  - `round-trips edits to disk` (Chromium): create an OPFS folder with `main.typ`, open it through the test hook, type in the editor; within 2 s the OPFS file holds the new text.
  - `reloads an external change` (Chromium): write the OPFS file from the test; trigger a `focus` event; the editor shows the new text.
  - `conflict when both changed` (Chromium): change the OPFS file, then type in the editor before the next scan; `dialog-conflicts` opens with "Keep disk version".
  - `hidden where unsupported` (Firefox and WebKit): `menu-open-folder` isn't in the DOM.
- [ ] Checks (all five), then run `live-folder.spec.ts` in Firefox and WebKit too. Ask for a cross-review. Record, then commit: `feat(storage): live local folder projects [M4-T09]`

**Done when:** the tests pass; no file under `src/storage` uses `window` or `document`.

---

### M4-T10: OS file handlers

**Tier:** 1 · **Depends on:** M3 · **Read:** spec §7.2 (OS file handler row), §10 (manifest)

**Files:**
- Create: `src/app/file-launch.ts` (port), `src/app/file-launch.test.ts`
- Modify: `public/manifest.webmanifest`, `scripts/check-dist.mjs`, `src/app/main.ts`

**Interfaces:**
```ts
export function routeLaunchedFile(name: string): 'typ' | 'zip' | 'ignore';
export function setupFileLaunch(env: { launchQueue?: LaunchQueue; onFiles(files: File[]): void }): void;   // same shape as gati-chitra's
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests (`file-launch.test.ts`, with a fake `launchQueue` whose handles return `File` objects):
  - `routeLaunchedFile('paper.typ')` is `'typ'`; `'Project.ZIP'` is `'zip'`; `'notes.txt'` is `'ignore'`;
  - `setupFileLaunch` passes the launched files to `onFiles`, and does nothing without a `launchQueue`.
- [x] Run them and see them fail. Implement. A `.typ` file opens as a new project named after the file (without the extension), with that file as the main file. A `.zip` goes through the zip import as a new project.
- [x] Add to the manifest: `"file_handlers": [{ "action": "./", "accept": { "text/plain": [".typ"], "application/zip": [".zip"] } }]`. `check-dist.mjs` checks both extensions are present.
- [x] Checks (all five). Record, then commit: `feat(app): open .typ and .zip files from the OS [M4-T10]`

**Done when:** the tests pass.

---

### M4-T11: M4 release

**Tier:** 2 · **Depends on:** all M4 tasks · **Read:** spec §17 (M4 gates); this file's Review focus

**Steps:**
- [x] Brief.
- [x] Every M4 feature has a palette command and every new shortcut is in `SHORTCUT_HELP`. Add what's missing, with a test in `palette.spec.ts` that lists the expected command titles.
- [x] Run `npm run check:dist`: the initial JS budget is unchanged from M3 (within 2 KB), and every new chunk is under 80 KB gzip.
- [x] Run `BASE_PATH=/Mudrak/ npm run test:e2e` (all five projects). Fix failures with `systematic-debugging`.
- [x] Confirm each Review focus item has a passing test; name the tests in `handoff.md`.
- [ ] Get a cross-review of the milestone (index prompt 2.5.1) and fix the findings (2.5.2).
- [ ] Set `package.json` to version `0.4.0`. Commit: `release: v0.4.0 editor power and local folders [M4-T11]`. Tag it: `git tag v0.4.0`.
- [x] Stop and list the owner's manual checks:
  - in Chrome on the Mac, open a real Typst folder with "Open local folder…", edit, and confirm the file changes on disk; edit it in another editor and confirm Mudrak reloads it;
  - install Mudrak as an app in Chrome and double-click a `.typ` file to open it;
  - merge, push and check the deploy.

**Done when:** every M4 gate in spec §17 is checked; the tag exists.
