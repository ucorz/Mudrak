# Mudrak M2 (v0.2): Projects, Files and Local Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax. Without skills, follow AGENTS.md §4. Read `AGENTS.md` and the index first.

**Goal:** Many projects with folders, safe import of local files, folders and zips (with a report), templates, project export, local history, trash, one editing tab per project, and durable storage.

**Architecture:** Every file operation goes through `ProjectStore`. Imports run as a pipeline: collect, plan (pure rules), read, classify, hash, then one atomic write. Zip work happens in a dedicated worker, using fflate's synchronous API.

**Tech stack:** index §3.1. New in M2: `fflate`, `@codemirror/merge`.

**Spec:** §7.1–§7.4, §7.6, §8.4, §8.5, §9.3, §9.5, §12.2 items 3–4, §14, §15.

**Branch:** `m2-projects-import`. **Tag at the end:** `v0.2.0`.

## Global constraints

Index §3 applies to every task. M2 adds two rules:
- User file content never reaches the DOM as markup. Images display through `<img src="blob:…">`, and text displays only in CodeMirror.
- Every limit and message comes from `LIMITS` and `MSG`. No new literal numbers.

## Review focus

1. **Hostile import:** a zip bomb, `../` paths, 10,000 tiny files, a 2 GB file and case duplicates are rejected or skipped without freezing the page (M2-T05 tests `hostile import is safe` and `never reads oversize files`).
2. **Quota exceeded mid-import:** no partial project is left behind (M2-T05 test `import is atomic on quota error`).
3. **Case-only rename** (`Fig.png` to `fig.png`) works (M2-T01 test `renames by case only`).
4. **Two tabs, one project:** one tab edits and the other is read-only (M2-T12 test `second tab is read-only`).
5. **Deleting the main file:** a clear message appears and the app doesn't crash (M2-T07 test `deleting the main file asks for a new one`).

---

### M2-T01: Full project store

**Tier:** 2 · **Depends on:** M1 · **Read:** spec §7.1, §15; index §4

**Files:**
- Create: `src/storage/errors.ts`
- Modify: `src/storage/project-store.ts`, `src/storage/idb-store.ts`, `src/storage/idb-store.test.ts`

**Interfaces** (methods added to `ProjectStore`):
```ts
writeMany(projectId: ProjectId, files: NewFile[]): Promise<FileEntry[]>;       // atomic: all or nothing; a NewFile id is kept
duplicateProject(id: ProjectId, name: string): Promise<Project>;               // new project id and new file ids
trashProject(id: ProjectId): Promise<void>;  restoreProject(id: ProjectId): Promise<void>;  purgeProject(id: ProjectId): Promise<void>;
listTrashedProjects(): Promise<Project[]>;
createFolder(projectId: ProjectId, path: string): Promise<void>;
listFolders(projectId: ProjectId): Promise<string[]>;
renamePath(projectId: ProjectId, from: string, to: string): Promise<void>;     // file or folder; children move; keeps file ids
trashPath(projectId: ProjectId, path: string): Promise<void>;                  // file or folder (and children)
restorePath(projectId: ProjectId, fileId: FileId): Promise<string>;           // returns the path used: 'name (2).ext' if the old path is taken
listTrashedFiles(projectId: ProjectId): Promise<FileEntry[]>;
purgeExpired(now: number): Promise<number>;                                     // older than TRASH.maxAgeDays
// errors.ts
export class PathExistsError extends Error {}  export class NotFoundError extends Error {}  export class StorageFullError extends Error {}
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests (fake-indexeddb, a fresh database per test):
  - `writeMany is atomic`: the third of three files has an empty path, it throws, and none of the three exist afterwards.
  - `renames a folder with its children`: `ch/a.typ` and `ch/b.typ` become `chapters/a.typ` and `chapters/b.typ` with the same file ids.
  - `renames by case only`: `Fig.png` becomes `fig.png` and the file id is kept.
  - `refuses to overwrite`: renaming onto an existing path throws `PathExistsError`.
  - `trash and restore a file`: after `trashPath`, `listFiles` excludes it and `listTrashedFiles` includes it; `restorePath` brings it back.
  - `restore next to a new file of the same name`: trash `a.typ`, create a new `a.typ`, restore the old one; it comes back as `a (2).typ`.
  - `path checks ignore trashed files`: creating `a.typ` while a trashed `a.typ` exists works.
  - `purgeExpired removes old trash`: something trashed 31 days before `now` is purged, and something trashed 1 day before is kept.
  - `duplicateProject copies with new ids`.
  - `QuotaExceededError becomes StorageFullError`: inject a database that throws `DOMException('…', 'QuotaExceededError')`.
- [x] Run them and see them fail. Implement each method in one `readwrite` transaction. A rename moves the record to the new path key and keeps `id`.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(storage): folders, rename, duplicate and trash in the project store [M2-T01]`

**Done when:** the tests pass; every method that changes data runs in exactly one transaction.

---

### M2-T02: Path rules

**Tier:** 1 · **Depends on:** M1 · **Read:** spec §7.2 (pipeline steps 2–4), §14

**Files:**
- Create: `src/core/paths.ts`, `src/core/paths.test.ts`

**Interfaces:**
```ts
export type PathProblem = 'absolute' | 'dot-segment' | 'empty-segment' | 'control-char' | 'too-long' | 'too-deep' | 'name-too-long';
export function normalizePath(raw: string): string;   // '\' → '/', strip leading './' (repeatedly), NFC. Never resolves '..'.
export function checkPath(path: string): PathProblem | null;
export function isIgnoredPath(path: string): boolean;  // a segment is in IGNORED_NAMES, or starts with IGNORED_PREFIX
export function stripCommonRoot(paths: string[]): { root: string | null; paths: string[] };
export function findCaseDuplicates(paths: string[]): string[][];
export function dirname(p: string): string;   // '' at the top level
export function basename(p: string): string;
export function extname(p: string): string;   // lowercase, without the dot; '' when there is none
export function joinPath(dir: string, name: string): string;
```

**Steps:**
- [x] Brief.
- [x] Write the failing table tests:

  | Input | `normalizePath` | `checkPath` of the result |
  |---|---|---|
  | `.\chapters\a.typ` | `chapters/a.typ` | `null` |
  | `/etc/passwd` | same | `'absolute'` |
  | `C:\x.typ` | `C:/x.typ` | `'absolute'` |
  | `a/../b.typ` | same | `'dot-segment'` |
  | `a/./b.typ` | same | `'dot-segment'` |
  | `a//b.typ` | same | `'empty-segment'` |
  | `a/` | same | `'empty-segment'` |
  | `a\u0000b` | same | `'control-char'` |
  | 241 × `a` | same | `'too-long'` |
  | 33 segments `a/a/…/a` | same | `'too-deep'` |
  | a 121-character name | same | `'name-too-long'` |
  | `e\u0301.typ` (NFD) | `é.typ` (NFC) | `null` |

  Also:
  - `isIgnoredPath` is true for `.git/config`, `x/node_modules/y.js`, `._a.typ` and `a/.DS_Store`, and false for `main.typ` and `.github/x.yml`.
  - `stripCommonRoot(['p/main.typ', 'p/a/b.typ'])` is `{ root: 'p', paths: ['main.typ', 'a/b.typ'] }`; `stripCommonRoot(['main.typ', 'p/x'])` returns `root: null` and the paths unchanged.
  - `findCaseDuplicates(['A.typ', 'a.typ', 'b.typ'])` is `[['A.typ', 'a.typ']]`.
  - `extname('X.PNG')` is `'png'`; `dirname('a.typ')` is `''`; `joinPath('', 'a.typ')` is `'a.typ'`.
- [x] Run them and see them fail. Implement them as pure functions with no imports except `src/core/constants.ts`.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(core): path rules for imports [M2-T02]`

**Done when:** every table row passes.

---

### M2-T03: Text or binary

**Tier:** 1 · **Depends on:** M2-T02 · **Read:** spec §7.2 step 6

**Files:**
- Create: `src/import/classify.ts`, `src/import/classify.test.ts`

**Interfaces:** `classifyFile(path: string, bytes: Uint8Array): 'text' | 'binary'`.

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `a.typ` holding "= Hi" is text;
  - `a.png` starting with the PNG signature is binary;
  - `notes` (no extension) holding "hello" is text;
  - `data.bin` containing a NUL byte is binary;
  - `big.typ` of 6 MiB is binary;
  - `bad.typ` containing byte `0xff` (invalid UTF-8) is binary;
  - `x.unknown` of 2 MiB of ASCII is binary (over `LIMITS.textSniffMaxBytes`).
- [x] Implement. Text needs all of these:
  - the extension is in `TEXT_EXT`, or the extension is unknown and the file is at most `LIMITS.textSniffMaxBytes`;
  - the size is at most `LIMITS.maxEditableTextBytes`;
  - no NUL byte;
  - `new TextDecoder('utf-8', { fatal: true })` doesn't throw.

  Anything else is binary.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `feat(import): text and binary classification [M2-T03]`

**Done when:** the tests pass.

---

### M2-T04: Zip guard and zip worker

**Tier:** 2 · **Depends on:** M2-T02 · **Read:** spec §4 (D8), §7.2 step 5, §12.2 item 4, §14 (zip limits)

**Files:**
- Create: `src/import/zip-guard.ts`, `src/import/zip-guard.test.ts`, `src/import/zip-core.ts`, `src/import/zip-core.test.ts`, `src/import/zip.worker.ts`, `src/import/zip-client.ts`
- Modify: `package.json` (`fflate@0.8.3`)

**Interfaces:**
```ts
export interface ZipEntryInfo { name: string; originalSize: number; compressedSize: number }
export type ZipVerdict = { ok: true } | { ok: false; reason: 'too-many-entries' | 'too-large' | 'ratio'; detail: string };
export function checkZipEntries(entries: ZipEntryInfo[], limits?: ZipLimits): ZipVerdict;
export type ZipLimits = Pick<typeof LIMITS, 'zipMaxEntries' | 'zipMaxTotalBytes' | 'zipMaxRatio' | 'zipRatioMinBytes' | 'maxFileBytes'>;
export function extractZip(bytes: Uint8Array, limits?: ZipLimits): { verdict: ZipVerdict; files: { path: string; bytes: Uint8Array }[] };
export function createZip(files: { path: string; bytes: Uint8Array }[]): Uint8Array;
export interface ZipClient { extract(bytes: ArrayBuffer): ReturnType<typeof extractZip> extends infer R ? Promise<R> : never; create(files: { path: string; bytes: Uint8Array }[]): Promise<Uint8Array>; dispose(): void }
export function createZipClient(createWorker?: () => Worker): ZipClient;
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `zip-guard.test.ts`:
    - 5,001 entries fail with `too-many-entries`;
    - a total over 500 MiB fails with `too-large`;
    - a 2 MiB entry with a 1 KiB compressed size fails with `ratio`;
    - a 100 KiB entry at ratio 300 is OK (under `zipRatioMinBytes`);
    - a single entry over `maxFileBytes` fails with `too-large`.
  - `zip-core.test.ts` (fflate runs in Node):
    - `createZip` then `extractZip` round-trips three files;
    - directories are skipped;
    - with test limits `{ zipMaxTotalBytes: 1 MiB, zipMaxRatio: 10, zipRatioMinBytes: 1024, zipMaxEntries: 10, maxFileBytes: 1 MiB }`, a zip of 2 MiB of zeros is rejected and no file bytes are returned.
- [x] Implement `extractZip`:
  1. **First pass:** `unzipSync(bytes, { filter: f => { collect({ name: f.name, originalSize: f.originalSize, compressedSize: f.size }); return false } })`, then `checkZipEntries`.
  2. **Second pass:** only if the verdict is OK, use fflate's streaming `Unzip` with `UnzipInflate` (synchronous). Count the output bytes per entry and in total, and stop with `too-large` if the real sizes pass the limits; declared sizes can lie.

  Never use fflate's async APIs (`unzip`, `zip`, `AsyncUnzipInflate`): they spawn `blob:` workers, which the CSP forbids.
- [x] `zip.worker.ts` handles `extract` and `create` messages and transfers buffers. `zip-client.ts` routes replies by request id, like `EngineClient`.
- [x] Checks: `npm run lint && npm test && npm run build && npm run check:dist`
- [x] Record, then commit: `feat(import): zip guard and zip worker [M2-T04]`

**Done when:** the tests pass; `grep -rn "AsyncUnzipInflate\|unzip(\|zip(" src/import` finds no async fflate calls.

---

### M2-T05: Import pipeline

**Tier:** 3 · **Depends on:** M2-T01 to T04 · **Read:** spec §7.1 (main-file detection), §7.2 (whole), §7.3; index §6

**Files:**
- Create: `src/import/collect.ts`, `src/import/plan.ts`, `src/import/plan.test.ts`, `src/import/main-file.ts`, `src/import/main-file.test.ts`, `src/import/run.ts`, `src/import/run.test.ts`, `tests/support/hostile.ts`, `tests/fixtures/projects/multi-file/` (`main.typ`, `chapters/intro.typ`, `lib/util.typ`, `images/fig.svg`, `images/photo.png`, `refs.bib`)

**Interfaces:**
```ts
export interface ImportEntry { path: string; size: number; read(): Promise<Uint8Array> }
export function collectFromFiles(files: ArrayLike<File>): ImportEntry[];               // uses webkitRelativePath when present
export function collectFromDataTransfer(dt: DataTransfer): Promise<ImportEntry[]>;      // see the steps
export function collectFromZip(zip: ArrayBuffer, client: ZipClient): Promise<{ entries: ImportEntry[]; verdict: ZipVerdict }>;
export type SkipReason = 'too-large' | 'hidden' | 'unsafe-path' | 'case-duplicate' | 'project-limit';
export interface ImportPlan { projectName: string | null; accepted: ImportEntry[]; skipped: { path: string; reason: SkipReason; detail?: string }[]; totalBytes: number }
export function planImport(entries: ImportEntry[], opts?: { existingPaths?: string[]; existingBytes?: number; limits?: typeof LIMITS }): ImportPlan;
export function detectMainFile(paths: string[], typstToml?: string): string | null;   // spec §7.1 rules 1–5
export type NameConflictChoice = 'replace' | 'keep-both' | 'skip';
export interface ImportReport { projectId: ProjectId; imported: number; bytes: number; skipped: ImportPlan['skipped']; mainFile: string | null; fonts: string[] }
export function runImport(
  plan: ImportPlan,
  target: { kind: 'new'; name: string } | { kind: 'existing'; projectId: ProjectId; folder: string; onConflict: (path: string) => Promise<{ choice: NameConflictChoice; applyToAll: boolean }> },
  deps: { store: ProjectStore },
): Promise<ImportReport>;
```

**Steps:**
- [x] Brief and scratch plan (a tier-3 task).
- [x] `tests/support/hostile.ts` exports in-memory builders:
  - `traversalEntries()`: `../evil.typ`, `/abs.typ`, `C:\win.typ`, `ok/../../x.typ`, `a//b.typ`.
  - `manyFiles(n)`.
  - `hugeEntry()`: `size` is 2 GiB and `read()` throws `'must not read'`.
  - `caseDuplicates()`: `Fig.png` and `fig.png`.
  - `svgWithScript()`: `images/x.svg` containing `<script>window.__pwned=1</script>` and `onload="window.__pwned=2"`.
  - `htmlFile()`: `page.html` with a script.
- [x] Write the failing tests:
  - `plan.test.ts`:
    - `strips the folder name and uses it as the project name`;
    - `skips hidden files with reason hidden`;
    - `skips each traversal entry with unsafe-path`;
    - `skips the huge entry as too-large without reading it`;
    - `keeps the first of a case duplicate and skips the second`;
    - `stops at maxFilesPerProject with project-limit`;
    - `paths are processed in sorted order` (deterministic).
  - `main-file.test.ts`:
    - `['main.typ', 'a.typ']` gives `'main.typ'`;
    - `['paper.typ', 'img/x.png']` gives `'paper.typ'`;
    - `['b.typ', 'a.typ']` gives `'a.typ'`;
    - `['src/x.typ']` gives `'src/x.typ'`;
    - with `typst.toml` holding `[template]`, `path = "template"` and `entrypoint = "main.typ"`, and the file `template/main.typ` present, `['lib.typ', 'template/main.typ', 'typst.toml']` gives `'template/main.typ'`;
    - `['src/b.typ', 'src/a/c.typ']` gives `'src/b.typ'` (the shallowest, then A–Z);
    - `[]` and `['img/x.png']` give `null`.
  - `run.test.ts` (fake-indexeddb):
    - `imports a new project atomically`;
    - `import is atomic on quota error`: a store whose `createProject` throws `StorageFullError` leaves `listProjects()` empty and rethrows;
    - `existing project: replace, keep-both and skip`, where keep-both names the file `name (2).ext`;
    - `report lists fonts (.ttf/.otf/.ttc) and the main file`.
- [x] Implement:
  - `detectMainFile`, in order: `main.typ` at the root; the `[template]` table of `typst.toml` (read `path` and `entrypoint` with the line pattern `^\s*(path|entrypoint)\s*=\s*"([^"]+)"`, and join them) if that file exists; the only root `.typ`; the first root `.typ` A–Z; the shallowest `.typ` anywhere, A–Z among equals; otherwise `null`.
  - `planImport`: normalize, strip the common root, then check in this order: hidden, unsafe path, too large, case duplicate, project limit.
  - `runImport`: read the accepted entries only, then classify and hash them. A new project is one `createProject` call; an existing project is one `writeMany` call.
  - `collectFromDataTransfer`: call `item.webkitGetAsEntry()` for every item synchronously, inside the drop handler, before any `await`. If it returns `null`, fall back to `item.getAsFile()`. Then walk directories with `createReader().readEntries()`, called repeatedly until it returns an empty array.
- [x] `multi-file` fixture:
  - `main.typ` uses `#import "lib/util.typ": shout`, `#include "chapters/intro.typ"`, `#image("images/fig.svg")`, `#image("/images/photo.png", width: 1cm)` (an absolute path, spec §6.2) and `#bibliography("refs.bib")`, and cites `@knuth1984`.
  - `lib/util.typ`: `#let shout(body) = upper(body)`. `chapters/intro.typ`: `= Introduction` and `#lorem(30)`. `refs.bib` and `images/fig.svg`: the same content as the Academic Paper template's `refs.bib` and `figure.svg`.
  - Create `photo.png` from this 1×1 PNG: `node --input-type=commonjs -e "require('fs').writeFileSync('tests/fixtures/projects/multi-file/images/photo.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))"`
- [ ] Checks: `npm run lint && npm test && npm run build`. Ask for a cross-review.
- [x] Record, then commit: `feat(import): import pipeline with atomic writes and report [M2-T05]`

**Done when:** the tests pass; no code path calls `read()` on a skipped entry.

---

### M2-T06: File tree

**Tier:** 2 · **Depends on:** M2-T01 · **Read:** spec §10 (Explorer), §7.1; index §5

**Files:**
- Create: `src/app/explorer/tree-model.ts`, `src/app/explorer/tree-model.test.ts`, `src/app/explorer/tree.ts`, `src/app/explorer/project-switcher.ts`, `src/app/explorer/explorer.ts`, `src/app/explorer/explorer.css`, `tests/e2e/explorer.spec.ts`
- Modify: `src/app/main.ts`, `src/app/project-loader.ts`

**Interfaces:**
```ts
export interface TreeNode { path: string; name: string; kind: 'file' | 'folder'; children?: TreeNode[]; isMain?: boolean }
export function buildTree(files: string[], folders: string[], mainFile: string): TreeNode[]; // folders first, then files, case-insensitive A–Z
export function visibleRows(tree: TreeNode[], expanded: Set<string>): { node: TreeNode; depth: number }[];
export function moveFocus(rows: { node: TreeNode }[], current: string, key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'): string;
export function mountTree(el: HTMLElement, opts: { onOpen(path: string): void; onContextMenu(path: string, x: number, y: number): void; onToggle(path: string): void }): { render(rows: { node: TreeNode; depth: number }[], selected: string | null): void; focusPath(p: string): void };
export interface SwitcherAction { id: string; label: string; run(): void }
export function mountProjectSwitcher(el: HTMLElement, store: ProjectStore, opts: { onSwitch(id: ProjectId): void; actions: SwitcherAction[] }): { refresh(): Promise<void>; addAction(a: SwitcherAction): void };
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `tree-model.test.ts`:
    - `buildTree(['b.typ', 'A.typ', 'ch/x.typ'], ['ch', 'empty'], 'A.typ')` gives `ch` and `empty` (folders) first, then `A.typ` with `isMain`, then `b.typ`;
    - `visibleRows` hides the children of collapsed folders;
    - `moveFocus` stays inside the bounds.
  - `explorer.spec.ts`:
    - `tree uses ARIA roles`: `role="tree"`, items with `role="treeitem"`, `aria-level`, and `aria-expanded` on folders.
    - `keyboard navigation`: Down, Right (expands), Enter (opens the file in the editor).
    - `main file shows the main tag`.
    - `project switcher switches projects`.
- [x] Implement:
  - The switcher (`project-switcher`) is a button with the current project's name that opens a menu: every project (newest first, the current one checked), then the actions. This task adds one action, "New project": a project named "Untitled" (then "Untitled 2" and so on) with `main.typ` holding `= Untitled` and origin `'new'`. Later tasks add "Trash…" (M2-T13), "Storage…" (M2-T14) and "Settings…" (M3-T06) with `addAction`.
  - The segmented toggle `Files | Outline | Sync` uses gati-chitra's pill style; Outline and Sync show empty states until M4 and M5.
  - The header icons (`btn-new-file`, `btn-new-folder`, `btn-import`, `btn-templates`) are added in M2-T07, M2-T08 and M2-T10.
- [x] Checks (all five). Record, then commit: `feat(explorer): project switcher and accessible file tree [M2-T06]`

**Done when:** the tests pass; axe is clean on the Explorer.

---

### M2-T07: File actions

**Tier:** 2 · **Depends on:** M2-T06 · **Read:** spec §7.1; index §5

**Files:**
- Create: `src/app/explorer/actions.ts`, `src/app/explorer/names.ts`, `src/app/explorer/names.test.ts`, `src/app/explorer/context-menu.ts`, `tests/e2e/file-actions.spec.ts`
- Modify: `src/app/explorer/explorer.ts`, `src/app/explorer/tree.ts`

**Interfaces:**
- `copyName(path: string, existing: Set<string>): string`: `a.typ` becomes `a copy.typ`, then `a copy 2.typ`, and so on.
- `isValidName(name: string): boolean`: not empty, no `/`, and `checkPath` passes.

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `names.test.ts`: `copyName('a.typ', new Set(['a.typ']))` is `'a copy.typ'`; with `'a copy.typ'` also taken, it's `'a copy 2.typ'`; `isValidName('x/y')` is false.
  - `file-actions.spec.ts`:
    - `new file`: it is named inline and opens;
    - `new folder`;
    - `rename with F2`;
    - `delete moves to trash`, with an Undo toast;
    - `duplicate`;
    - `set as main file`;
    - `download a file`: a download event with the same bytes;
    - `drag a file into a folder`;
    - `deleting the main file asks for a new one`: `MSG.mainFileDeleted` appears and the app doesn't crash;
    - `project menu renames, duplicates and deletes`: the "…" button next to the switcher offers Rename project, Duplicate project and Delete project; Delete moves the project to Trash and opens the next project (or creates "Untitled" when none is left).
- [x] Implement the file and project actions through `ProjectStore`. After every change, refresh the tree and send the right update to the engine (`updateFile` or `removeFile`, or `openProject` for a folder rename). Show a "…" button per row and a right-click context menu.
- [x] Checks (all five). Record, then commit: `feat(explorer): file and folder actions [M2-T07]`

**Done when:** the tests pass.

---

### M2-T08: Import UI

**Tier:** 2 · **Depends on:** M2-T05, T07 · **Read:** spec §7.2 (methods table, report), §9.4; index §5

**Files:**
- Create: `src/app/import-ui.ts`, `src/app/dialogs/import-report.ts`, `src/app/dialogs/name-conflict.ts`, `src/app/editor/paste-image.ts`, `src/app/editor/paste-image.test.ts`, `tests/e2e/import.spec.ts`
- Modify: `src/app/explorer/explorer.ts`, `src/app/editor/editor.ts`

**Interfaces:** `pastedImageName(d: Date, ext: string): string` gives `assets/pasted-YYYYMMDD-HHmmss.<ext>` in local time.

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `paste-image.test.ts`: `pastedImageName(new Date(2026, 11, 5, 9, 7, 3), 'png')` is `'assets/pasted-20261205-090703.png'`.
  - `import.spec.ts`:
    - `import files into the current project`;
    - `import a folder as a new project`: `setInputFiles` on the folder input with `tests/fixtures/projects/multi-file`; the report says 6 files, the main file is `main.typ`, and the project compiles with no errors;
    - `import a zip`;
    - `drop files on the explorer`: a `DataTransfer` built with `page.evaluateHandle` and dispatched as `drop`;
    - `paste an image`: it saves under `assets/` and inserts `#image("assets/pasted-…png")`;
    - `hostile import is safe`: import the hostile set; the report lists every skip reason; after `main.typ` shows `images/x.svg` with `#image(…)` and the preview renders it, `window.__pwned` is still `undefined`;
    - `name conflict dialog offers replace, keep both, skip`;
    - `imports 500 small files within 3 s`: build 500 one-line `.typ` files in memory and import them as a folder; the report appears within 3,000 ms of the input event, and the page answers a click on the theme switch during the import.
- [x] Implement:
  - The Import menu: `menu-import-files`, `menu-import-folder` (hidden when `'webkitdirectory' in HTMLInputElement.prototype` is false) and `menu-import-zip`.
  - A window-wide drop overlay.
  - Folder and zip imports default to a new project; plain files go into the current project, in the selected folder.
  - The report dialog uses the `MSG.skip*` texts.
  - After a successful first import, call the persistence request from M2-T14 if it exists; otherwise leave a note in `handoff.md`.
- [ ] Checks (all five). Record, then commit: `feat(import): import menu, drag and drop, paste and report dialog [M2-T08]`

**Done when:** the tests pass.

---

### M2-T09: Editor tabs

**Tier:** 2 · **Depends on:** M2-T06 · **Read:** spec §7.1 (tabs, viewers), §12.2 item 3

**Files:**
- Create: `src/app/editor/tabs-model.ts`, `src/app/editor/tabs-model.test.ts`, `src/app/editor/tabs.ts`, `src/app/editor/viewers.ts`, `tests/e2e/tabs.spec.ts`
- Modify: `src/app/editor/editor.ts`, `src/app/project-loader.ts`

**Interfaces:**
```ts
export interface TabsState { open: string[]; active: string | null }
export function openTab(s: TabsState, path: string): TabsState;   // appends if new; activates
export function closeTab(s: TabsState, path: string): TabsState;  // activates the right neighbour, else the left, else null
export function renameTab(s: TabsState, from: string, to: string): TabsState;
```

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `tabs-model.test.ts`: open, close (the neighbour rule), and rename keeps the order.
  - `tabs.spec.ts`:
    - `undo survives tab switches`: edit `a.typ`, switch to `b.typ`, switch back, and Mod+Z undoes the edit in `a.typ`.
    - `images open in the image viewer`: `image-viewer` contains an `img` and no inline `svg`; opening the hostile `images/x.svg` from `tests/support/hostile.ts` leaves `window.__pwned` undefined.
    - `other binaries show info and Download`.
    - `middle-click closes a tab`.
- [x] Implement. Keep one CodeMirror `EditorState` per open text file in a `Map`, and switch with `view.setState`. Revoke image object URLs when a tab closes.
- [ ] Checks (all five). Record, then commit: `feat(editor): tabs with per-file undo and binary viewers [M2-T09]`

**Done when:** the tests pass.

---

### M2-T10: Templates

**Tier:** 2 · **Depends on:** M2-T06 · **Read:** spec §9.5

**Files:**
- Create: `public/templates/resume/…`, `public/templates/math-notes/…`, `public/templates/letter/…`, `public/templates/slides/…`, `public/templates/thesis/…` (with `main.typ`, `chapters/01-introduction.typ`, `chapters/02-method.typ`, `lib/macros.typ`, `images/diagram.svg`, `refs.bib`), `src/app/dialogs/templates.ts`, `tests/e2e/templates.spec.ts`
- Modify: `public/templates/index.json` (each entry gets `id`, `name`, `description`, `main` and `files`)

**Steps:**
- [x] Brief.
- [x] Write the failing test `templates.spec.ts`, `every template compiles`: for each `index.json` entry, create a project from the Templates dialog, wait for the compile, and expect 0 errors and at least 1 page.
- [x] Write the templates. None may use packages or `datetime.today()`; they must work offline on the first visit.
  - **Resume/CV:** a name header, a contact line, and Experience, Education and Skills sections laid out with `grid`.
  - **Math Notes:** theorem and proof boxes from `block` and `counter("theorem")`, numbered equations and a matrix.
  - **Formal Letter:** sender and recipient blocks, a literal date, a subject line, the body and a signature.
  - **Slides:** `#set page(width: 25.4cm, height: 14.29cm)`, one slide per `#pagebreak()`, then a title slide, a bullet slide and an equation slide.
  - **Thesis:** multi-file, using `#import "lib/macros.typ": *` and `#include` for each chapter, an image and a bibliography.
- [x] The Templates dialog (`dialog-templates`), opened by `btn-templates` in the Explorer header: one card per template with its name and description; "Create" makes a new project (origin `'template'`) and switches to it.
- [x] Checks (all five). Record, then commit: `feat(templates): five more templates and the templates dialog [M2-T10]`

**Done when:** all six templates compile with zero errors.

---

### M2-T11: Project export

**Tier:** 1 · **Depends on:** M2-T04 · **Read:** spec §6.8, §11.2 (manifest shape)

**Files:**
- Create: `src/core/manifest.ts`, `src/core/manifest.test.ts`, `src/app/export-project.ts`, `tests/e2e/export-project.spec.ts`
- Modify: `src/app/dialogs/export.ts` (add `export-zip` and `export-file`)

**Interfaces:** `buildManifest(project: Project, files: FileEntry[], appVersion: string): TypstManifest`, where `TypstManifest = { schema: 1; projectId: string; name: string; mainFile: string; typstVersion: string; appVersion: string; updatedAt: number; files: { fileId: string; path: string; sha256: string; size: number; modifiedAt: number }[] }`.

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `manifest.test.ts`: the files are sorted by path, and every field is copied.
  - `export-project.spec.ts`:
    - `exports the project as zip`: the download is `<slug>.zip`; unzip it in the test with fflate; it contains `main.typ` and `.typst-manifest.json` with a matching `sha256`.
    - `exports the current file`.
- [x] Implement with `createZipClient().create(...)` and `downloadBlob`. `appVersion` is `__APP_VERSION__`. Add "Download project" (the same zip) to the project menu from M2-T07.
- [x] Checks (all five). Record, then commit: `feat(export): project zip and current-file export [M2-T11]`

**Done when:** the tests pass.

---

### M2-T12: One editing tab per project

**Tier:** 2 · **Depends on:** M2-T01 · **Read:** spec §8.5

**Files:**
- Create: `src/storage/locks.ts`, `src/storage/locks.test.ts`, `src/app/read-only.ts`, `tests/e2e/tabs-lock.spec.ts`
- Modify: `src/app/project-loader.ts`, `src/app/editor/editor.ts` (a read-only compartment)

**Interfaces:**
```ts
export interface ProjectLock { readonly held: boolean; release(): void; onLost(cb: () => void): void }
export function acquireProjectLock(projectId: ProjectId, opts?: { steal?: boolean; locks?: LockManager }): Promise<ProjectLock>;
export type ChannelMessage = { type: 'projects-changed' } | { type: 'settings-changed'; key: string };
export function createChannel(onMessage: (m: ChannelMessage) => void, factory?: (name: string) => BroadcastChannel): { post(m: ChannelMessage): void; close(): void };
```

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `locks.test.ts`, with a fake `LockManager` that follows the Web Locks semantics for `ifAvailable` and `steal`:
    - the first acquire is held; the second is not;
    - a steal makes the first one's `onLost` fire.
  - `tabs-lock.spec.ts`, two pages in one browser context:
    - `second tab is read-only`: the second page shows `banner-other-tab` with `MSG.otherTab`, and typing doesn't change the document;
    - `edit here instead moves the lock`;
    - `project list syncs across tabs`.
- [ ] Implement with `navigator.locks.request(LOCKS.projectPrefix + id, { ifAvailable: true }, …)`. Hold the lock by returning a promise that resolves on `release()`. A steal uses `{ steal: true }`, and the old holder's promise rejects with `AbortError`, which calls `onLost`.
- [ ] Checks (all five). Record, then commit: `feat(storage): one editing tab per project with web locks [M2-T12]`

**Done when:** the tests pass.

---

### M2-T13: History and trash

**Tier:** 2 · **Depends on:** M2-T01, T09 · **Read:** spec §9.3, §14 (HISTORY, TRASH)

**Files:**
- Create: `src/storage/history.ts`, `src/storage/history.test.ts`, `src/app/dialogs/history.ts`, `src/app/dialogs/trash.ts`, `tests/e2e/history.spec.ts`
- Modify: `package.json` (`@codemirror/merge@6.13.0`), `src/app/project-loader.ts`

**Interfaces:**
```ts
export function shouldSaveInterval(lastSavedAt: number | undefined, now: number): boolean; // ≥ HISTORY.minIntervalMs since the last save
export function saveVersion(db: IDBPDatabase<MudrakSchema>, e: Omit<HistoryEntry, 'id' | 'createdAt'> & { createdAt?: number }): Promise<void>;
export function listVersions(db: IDBPDatabase<MudrakSchema>, fileId: FileId): Promise<HistoryEntry[]>;   // newest first
export function pruneHistory(db: IDBPDatabase<MudrakSchema>, now: number): Promise<number>;              // ≤ maxPerFile per file, ≤ maxAgeDays
```

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `history.test.ts`:
    - `shouldSaveInterval(undefined, 0)` is true; `(0, 119999)` is false; `(0, 120000)` is true;
    - pruning keeps the newest 50 for a file, and drops entries older than 30 days.
  - `history.spec.ts`:
    - `restore an older version`: edit, Mod+S, edit, open History, restore the first version; the content comes back, and a `before-restore` entry exists.
    - `trash dialog restores a deleted file`.
- [ ] Implement:
  - Save a version on every Mod+S, at most every 2 minutes while editing, and before a restore.
  - The History dialog (`dialog-history`) shows a read-only `@codemirror/merge` diff between the current text and the selected version.
  - The Trash dialog (`dialog-trash`) lists trashed files and projects, with Restore and Delete forever.
  - Call `purgeExpired` and `pruneHistory` once at startup.
  - Open History from a clock icon in the editor's corner strip; open Trash from the switcher action "Trash…".
- [ ] Checks (all five). Record, then commit: `feat(history): local history with diff and trash dialog [M2-T13]`

**Done when:** the tests pass; the merge view loads lazily (the budget passes).

---

### M2-T14: Storage durability

**Tier:** 1 · **Depends on:** M2-T01 · **Read:** spec §8.4, §12.4

**Files:**
- Create: `src/storage/usage.ts`, `src/storage/usage.test.ts`, `src/app/dialogs/storage.ts`, `src/app/storage-banners.ts`, `tests/e2e/storage.spec.ts`
- Modify: `src/app/main.ts`, `src/storage/db.ts` (fallback), `package.json` (move `fake-indexeddb@6.2.9` from devDependencies to dependencies, at the same version)

**Interfaces:**
- `requestPersistence(storage?: StorageManager): Promise<boolean>`
- `estimateUsage(storage?: StorageManager): Promise<{ usage: number; quota: number } | null>`
- `mudrakShare(db): Promise<number>`: the sum of file, history, package and font sizes.
- `openMudrakDbOrFallback(): Promise<{ db: IDBPDatabase<MudrakSchema>; persistent: boolean }>`

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `usage.test.ts`: `mudrakShare` sums the sizes; `requestPersistence` returns false when `persist` is missing.
  - `storage.spec.ts`:
    - `storage dialog shows usage and Mudrak's share`;
    - `blocked storage falls back and warns`: use an init script that makes `indexedDB.open` throw; `banner-storage` shows `MSG.storageBlocked`, and editing still works in memory.
- [ ] Implement:
  - Call `requestPersistence()` after the first project is created or imported.
  - The Storage dialog (`dialog-storage`) shows the origin total (shared by all ucorz apps), Mudrak's share, whether storage is persistent, and the buttons Empty trash and Export all projects (one zip with a folder per project slug). Open it from the switcher action "Storage…" and from the link in `banner-storage`.
  - The fallback: when the real `indexedDB` fails, set `globalThis.indexedDB` from a lazy `import('fake-indexeddb')` and open the same schema. The page then shows `MSG.storageBlocked`.
  - A `StorageFullError` anywhere shows `MSG.storageFull`.
- [ ] Checks (all five). Record, then commit: `feat(storage): persistent storage request and storage dialog [M2-T14]`

**Done when:** the tests pass; the fallback chunk is lazy (the budget passes).

---

### M2-T15: M2 release

**Tier:** 2 · **Depends on:** all M2 tasks · **Read:** spec §17 (M2 gates); this file's Review focus

**Steps:**
- [ ] Brief.
- [ ] Run `BASE_PATH=/Mudrak/ npm run test:e2e` (all five projects). Fix any failures with `systematic-debugging`.
- [ ] Add axe checks for every M2 dialog: import report, name conflict, templates, history, trash, storage, export.
- [ ] Confirm each Review focus item has a passing test; name the tests in `handoff.md`.
- [ ] Get a cross-review from a model of a different family (index prompt 2.5.1) and fix the findings (2.5.2).
- [ ] Set `package.json` to version `0.2.0`. Commit: `release: v0.2.0 projects, files and local import [M2-T15]`. Tag it: `git tag v0.2.0`.
- [ ] Stop and list the owner's manual checks:
  - import a real Typst project folder from the Mac in Safari and Chrome;
  - import a zip downloaded from typst.app;
  - merge, push and check the deploy.

**Done when:** every M2 gate in spec §17 is checked; the tag exists.
