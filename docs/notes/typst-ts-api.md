# typst.ts API notes (engine 0.8.0-rc4, Typst 0.15.1)

These notes were written on 2026-12-05 from the type definitions of the published npm packages. They exist so agents never guess the engine API. M1-T05 re-checks every line against the installed `node_modules` and marks it.

Marks: `[?]` not yet checked in this repo · `[ok file:line]` checked · `[changed]` differs; the corrected text follows on the next line.

M1-T05 checked every line on 2026-12-05 against the installed 0.8.0-rc4 packages. File paths in marks are relative to `node_modules/@myriaddreamin/`; `esm/` means `typst.ts/dist/esm/`.

## Packages

- [ok typst.ts/package.json, esm/index.d.mts:11] `@myriaddreamin/typst.ts@0.8.0-rc4`: the JS API, in `dist/esm/*.mjs` with `.d.mts` types.
- [ok typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm, scripts/engine-sizes.json] `@myriaddreamin/typst-ts-web-compiler@0.8.0-rc4`: `pkg/typst_ts_web_compiler_bg.wasm`, 30,167,169 bytes raw, about 10.9 MB gzip.
- [changed] `@myriaddreamin/typst-ts-renderer@0.8.0-rc4`: `pkg/typst_ts_renderer_bg.wasm`, about 1 MB raw (0.97 MB in 0.7.0).
  `@myriaddreamin/typst-ts-renderer@0.8.0-rc4`: `pkg/typst_ts_renderer_bg.wasm`, 1,278,771 bytes raw, 486,731 bytes gzip (`scripts/engine-sizes.json`).
- [ok typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm (contains the string `typst-assets-0.15.1`)] The 0.8.0-rc4 compiler WASM contains `typst-assets-0.15.1`, so it compiles Typst 0.15.1. The 0.7.0 WASM contains `typst-assets-0.14.2` (Typst 0.14.2). The 0.7.0 half is not re-checked here (0.7.0 isn't installed); check it before using D3's fallback.
- [ok `npm view <pkg>@0.8.0-rc4 time`: 2026-11-09T12:55–12:56Z] All three were published on 2026-11-09.

## Compiler (`dist/esm/compiler.d.mts`)

- [ok esm/compiler.d.mts:366] `createTypstCompiler(): TypstCompiler`
- [ok esm/compiler.d.mts:239] `compiler.init(options?: Partial<InitOptions>): Promise<void>`
- [ok esm/options.init.d.mts:54, esm/wasm.d.mts:10] `InitOptions.getModule: () => WebAssemblyModuleRef | Promise<WebAssemblyModuleRef>`. In `wasm.d.mts`: `WebAssemblyModuleRef = RequestInfo | URL | Response | BufferSource | WebAssembly.Module`. A `WebAssembly.Module` compiled on the page and posted to the worker is accepted.
- [ok esm/options.init.d.mts:42, 95, 99, 139, 156, 166, 174] `InitOptions.beforeBuild: BeforeBuildFn[]`. The helpers live in `options.init.d.mts`: `disableDefaultFontAssets()`, `loadFonts(fonts, options?)`, `preloadFontAssets(options)`, `preloadSystemFonts(options)`, `withAccessModel(accessModel)` and `withPackageRegistry(registry)`.
- [ok esm/compiler.d.mts:303] `addSource(path: string, source: string): void`
- [ok esm/compiler.d.mts:310, 315, 320, 250] `mapShadow(path: string, content: Uint8Array): void`, `unmapShadow(path: string): void`, `resetShadow(): void`, `reset(): Promise<void>`
- [changed] `compile(options): Promise<{ result?: Uint8Array; diagnostics?: DiagnosticMessage[] }>`, where options is `{ mainFilePath: string; root?: string; inputs?: Record<string, string>; format?: CompileFormatEnum; diagnostics: 'none' | 'unix' | 'full' }`.
  `compile(options): Promise<{ result?: Uint8Array; diagnostics?: DiagnosticsData[D][] }>` (esm/compiler.d.mts:127, 276), where options is `{ mainFilePath: string; root?: string; inputs?: Record<string, string>; format?: CompileFormatEnum; diagnostics?: 'none' | 'unix' | 'full' }` (esm/compiler.d.mts:54–86). `diagnostics` is optional; Mudrak always passes `'full'`, which makes each entry a `DiagnosticMessage`. `inputs: undefined` keeps the last `sys.inputs`, so pass `{}` to clear them.
- [changed] `CompileFormatEnum { vector = 0, pdf = 1 }`. Vector output is what the renderer loads; PDF output is the export.
  `CompileFormatEnum { vector = 0, pdf = 1, _dummy = 2 }` (esm/compiler.d.mts:11). Vector output is what the renderer loads; PDF output is the export. Never use `_dummy`.
- [ok esm/compiler.d.mts:19] `DiagnosticMessage = { package: string; path: string; severity: string; range: string; message: string }`. The text format of `range` is unknown: M1-T07 captures real samples into `tests/fixtures/diagnostics.json` and writes the parser against them.
- [ok esm/compiler.d.mts:290, 99] `query({ mainFilePath, selector, field? }): Promise<T>`
- [ok esm/compiler.d.mts:338, 325] `getSemanticTokens({ mainFilePath, resultId? })` and `getSemanticTokenLegend()`. Not used in v1 (Could).
- [ok esm/compiler.d.mts:269] `evictCache(maxAge: number)`. New in 0.8.x; 0.7.0 doesn't have it.
- [ok esm/compiler.d.mts:279, 352] `runWithWorld(...)` and `withIncrementalServer(...)`. Not used in v1.

## Fonts

- [ok esm/options.init.mjs:60] The default font URLs in `options.init.mjs` point at `https://cdn.jsdelivr.net/gh/typst/typst-assets@v0.13.1/files/fonts/`, even in 0.8.0-rc4. Mudrak never uses them: always pass `disableDefaultFontAssets()`, and load fonts from `${import.meta.env.BASE_URL}fonts/`. (Line 61 also points the dev assets at `typst-dev-assets@v0.15.0` on jsDelivr; `disableDefaultFontAssets()` turns both off.)
- [changed] `loadFonts(fonts: (string | Uint8Array | LazyFont)[], options?)`. A lazy font is fetched only when a document uses it. Its info comes from the font builder's `getFontInfo`. M1-T05 checks the exact `LazyFont` shape and how the bytes are fetched inside a worker (synchronous XHR or not).
  `loadFonts(fonts: (string | Uint8Array | LazyFont)[], options?)` (esm/options.init.d.mts:139). `LazyFont = { info: any } & ({ blob: (index: number) => Uint8Array } | { url: string })` (esm/options.init.d.mts:56). A lazy font is fetched only when a document first uses it. A `{ info, url }` font is read by `loadFontSync` (esm/init.mjs:73–88) with **synchronous** XHR (`open('GET', url, false)`, `overrideMimeType('text/plain; charset=x-user-defined')`), which browsers allow in workers. A failed request returns an empty `Uint8Array` without an error, so the worker must check the font URLs itself (M1-T07). To control fetching, pass `{ info, blob }` instead; `blob` must also return bytes synchronously.
- [ok esm/compiler.d.mts:136–184] `createTypstFontBuilder()` provides `init`, `addFontData`, `getFontInfo` and `build` (and `addLazyFont`). M1-T06 uses `getFontInfo` in Node to write `public/fonts/manifest.json`.
- [ok esm/init.mjs:53–58, M3-T07 `src/engine/compiler-fonts.test.ts` with the real 0.8.0-rc4 WASM in Node] Project fonts and font packs are added at init only. `init` runs every `beforeBuild` step against one font builder, so a second `loadFonts([Uint8Array, …])` after the default (lazy) loader adds raw fonts next to the defaults; Mudrak passes `[disableDefaultFontAssets(), defaults, loadFonts(projectFonts), withAccessModel, withPackageRegistry]`. Bytes that aren't a font are skipped without an error. A family no loaded font has is a warning, `unknown font family: <name in lower case>` (for example `unknown font family: noto sans sc`).
- [ok esm/compiler.d.mts:285] `TypstCompiler.setFonts(fonts: TypstFontResolver)` exists ("multiple compilers can share the same fonts"). Mudrak doesn't use it: a font change starts a new compiler (spec §5), which has no memory of earlier results by construction (see the package-miss row below).
- [ok esm/compiler.mjs:160–180; probe with the real WASM in Node, M3-T07] The `TypstCompiler` interface has no `free()`, but the driver's `compiler` field is the wasm-bindgen `TypstCompiler`, which has one. Without it an old compiler, with its fonts, is freed only when the garbage collector runs its `FinalizationRegistry`. Mudrak frees the old compiler (through a narrow cast) before it builds a new one, so two never hold the fonts at once. A second `free()`, or any call on a freed compiler, throws `null pointer passed to rust`, so Mudrak holds no compiler (`null`) until the new one is complete.
- [ok esm/init.mjs:73–88] `loadFontSync` keeps no cache: each new compiler fetches a lazy default font again (synchronous XHR) the first time a document uses it, answered by the HTTP cache or the service worker's font cache. Mudrak starts a new compiler only when a missed package arrives or the font key changes; the compiler made at init is replaced before it has compiled anything when the first project brings fonts, so a page load doesn't fetch a font twice. Offline, the rebuilt compiler relies on the font cache the warm-up fills (spec §8.1).

## Packages (`dist/esm/fs/package.d.mts`, `internal.types.d.mts`)

- [ok esm/internal.types.d.mts:27–28] `interface PackageRegistry { resolve(spec: PackageSpec, context: PackageResolveContext): string | undefined }`. Resolution is synchronous.
- [ok esm/internal.types.d.mts:19–22] `PackageSpec = { namespace: string; name: string; version: string }`
- [changed] `PackageResolveContext.untar(data: Uint8Array, callback: (path: string, data: Uint8Array, mtime: number) => void): void`. `FetchPackageRegistry` passes the raw `.tar.gz` bytes, so `untar` handles gzip. M1-T05 confirms this.
  `PackageResolveContext.untar(data, callback)` (esm/internal.types.d.mts:25; the compiler WASM links `flate2-1.1.9`) gunzips and calls `callback(path, data, mtime)` per entry, but `path` is the raw tar header name (the 100-byte name, with the ustar prefix) and GNU long-name (`L`) and pax `path` records are ignored. So its paths can differ from the paths a tar reader that honours those records checked, and a path over 100 bytes arrives cut (found by the M3-T04 review, which ran the real WASM's `ProxyContext.untar` in Node). Mudrak never calls it: its registry (`src/engine/registry.ts`, M3-T05) gunzips with fflate's synchronous API and reads the tar with `readTar` (`src/core/tar.ts`), the parser that judged the package before it was stored, and inserts the files itself.
- [changed] `FetchPackageRegistry` downloads from `https://packages.typst.org/preview/<name>-<version>.tar.gz` with synchronous XHR and caches nothing. Mudrak doesn't use it; it writes its own registry (M3-T05).
  `FetchPackageRegistry` downloads from `https://packages.typst.org/preview/<name>-<version>.tar.gz` with synchronous XHR (esm/fs/package.mjs:13–17) and caches only in memory, per instance (its `cache` map); nothing survives a reload. Mudrak doesn't use it; it writes its own registry (M3-T05).
- [ok esm/fs/memory.d.mts, esm/fs/package.mjs:41] `MemoryAccessModel` (`fs/memory.d.mts`) has `insertFile(path, data, mtime)`. `resolve()` returns the directory where the package files were inserted. `FetchPackageRegistry` uses `/@memory/fetch/packages/preview/<name>/<version>`; Mudrak uses `/@memory/packages/<namespace>/<name>/<version>`. (`mtime` is a `Date`.)
- [ok typst.ts/package.json exports `./fs/memory`; esm/fs/memory.mjs] Import it as `import { MemoryAccessModel } from '@myriaddreamin/typst.ts/fs/memory'`. It serves only paths that start with `/@memory/` (`readAll` and `getMTime` return `undefined` for others), so project files stay in the shadow (`addSource`, `mapShadow`). With it set, a missing project file still reports `failed to load file (access denied)`.
- [ok M3-T05 and its review, the real 0.8.0-rc4 compiler WASM in Node (`src/engine/registry.test.ts`, probes)] A compiler remembers a package miss (`resolve` returning `undefined`), and a resolved root the same way: later compiles don't call `resolve` again for that spec and keep reporting `package not found (searched for @preview/<name>:<version>)`, even once the package is available. In the same compiler these do **not** make it ask again: compiling again; `reset()`; `resetShadow()` alone; `evictCache(0)` alone; `evictCache(0)` before a source change; `evictCache(10)` after one; re-adding a source with identical text, or adding an unrelated file, and then `evictCache(0)`. These **do**: a real change to a project source (new text, or `resetShadow()` and adding the files back) followed, before the next compile, by `evictCache(0)` (a compile in between doesn't matter). That also clears a miss inside a package file (a package that imports a missing one). A new compiler (`createTypstCompiler()` plus `init` with the same module, access model and registry; about 15 ms, since the WASM instance is reused) always asks again. Mudrak uses a new compiler (`src/engine/compiler.ts`): it keeps the specs its compiler missed, reports them while an error still names them, and starts a new compiler, putting the project files back, before the next request after a missed package arrives. The edit-and-evict path would work too, but it rests on an undocumented interplay of source revisions and memoized results (and would need a real source change, made up when there is none, plus a full eviction), while a new compiler has no memory by construction.

## Renderer (`dist/esm/renderer.d.mts`, `options.render.d.mts`)

- [ok esm/renderer.d.mts:356, 163] `createTypstRenderer()`, then `renderer.init({ getModule })`.
- [ok esm/renderer.d.mts:331–332] `renderer.runWithSession(fn)` or `renderer.runWithSession({ format: 'vector', artifactContent }, fn)`. The session lives as long as `fn`'s promise is pending. To keep one session per open project, return a promise that resolves only when the project closes (the "StackedSession" pattern in the d.ts comments).
- [ok esm/renderer.d.mts:271, esm/options.render.d.mts:111] `renderer.manipulateData({ renderSession, action: 'reset' | 'merge', data: Uint8Array })` loads a new vector artifact into the session. (`action` is optional and defaults to `'reset'`.)
- [ok esm/renderer.d.mts:77, esm/internal.types.d.mts:8, esm/renderer.mjs:105–117] `session.retrievePagesInfo(): PageInfo[]`, where `PageInfo = { pageOffset: number; width: number; height: number }` in points.
- [changed] `renderer.renderSvg({ renderSession, data_selection?: { body?: boolean; defs?: boolean; css?: boolean; js?: boolean }, window?: Rect }): Promise<string>`. Every `data_selection` field defaults to true, so always pass `js: false`.
  `renderer.renderSvg({ renderSession, data_selection?: { body: boolean; defs: boolean; css: boolean; js: boolean }, window?: Rect }): Promise<string>` (esm/renderer.d.mts:218, esm/options.render.d.mts:85–99). Without `data_selection` every part is rendered, `js` included. When it is passed, all four fields are required, so always pass `{ body: true, defs: true, css: true, js: false }`.
- [ok esm/renderer.d.mts:78] `session.getSourceLoc(path: Uint32Array): string | undefined`. This could support preview-to-source jumps later (Could).
- [changed] `renderer.renderCanvas(...)` takes `OffscreenRenderCanvasOptions`. M4-T06 uses it for PNG export.
  `renderer.renderCanvas(options: RenderOptions<RenderCanvasOptions>)` (esm/renderer.d.mts:181) wants an `HTMLCanvasElement` or `CanvasRenderingContext2D`; the `OffscreenRenderCanvasOptions[]` form belongs to the older session API (esm/renderer.d.mts:129). Mudrak doesn't use it: spec §6.8 makes PNGs by rasterising the worker's page SVG on the main thread, and no plan card calls `renderCanvas`.
- [ok esm/renderer.d.mts:334, esm/options.render.d.mts:63–64] `renderer.renderDom(...)` needs the DOM, so Mudrak doesn't use it (the renderer runs in a worker).

## Facts about the glue code

- [ok typst-ts-web-compiler/pkg/typst_ts_web_compiler.mjs:1102–1103, 1124–1125] The compiler's wasm-bindgen glue imports `__wbg_new_no_args_*` and `__wbg_new_with_args_*`, which call `new Function(...)`. That's why typst.ts lives only in the worker. A worker loaded from a same-origin URL doesn't inherit the page's `<meta>` CSP, and GitHub Pages can't send a CSP header.
- [changed] `wasm-pack-shim.mjs` calls `new Function('m', 'return import(m)')` only on the Node.js path.
  `wasm-pack-shim.mjs` (both packages, line 8) calls `new Function('m', 'return import(m)')` only on the Node.js path. But typst.ts's own `ComponentBuilder.loadFonts` (esm/init.mjs:8) **constructs** the same `new Function` on every call, in browsers too, and calls it only when no fetcher is set. Under a CSP without `'unsafe-eval'` the construction itself throws, so any `loadFonts` or `disableDefaultFontAssets()` call fails on the page: one more reason typst.ts runs only in the worker.

## Checklist for M1-T05

Run each command from the repository root, then mark the matching lines above.

1. `grep -n "addSource\|mapShadow\|unmapShadow\|resetShadow\|compile(\|query(\|evictCache" node_modules/@myriaddreamin/typst.ts/dist/esm/compiler.d.mts`
2. `grep -n "export declare function\|LazyFont\|disableDefaultFontAssets\|withPackageRegistry\|withAccessModel" node_modules/@myriaddreamin/typst.ts/dist/esm/options.init.d.mts`
3. `cat node_modules/@myriaddreamin/typst.ts/dist/esm/fs/package.d.mts node_modules/@myriaddreamin/typst.ts/dist/esm/fs/memory.d.mts`
4. `grep -rn "untar" node_modules/@myriaddreamin/typst.ts/dist/esm/internal.types.d.mts node_modules/@myriaddreamin/typst.ts/dist/esm/fs/package.mjs`
5. `grep -n "data_selection\|window?" node_modules/@myriaddreamin/typst.ts/dist/esm/options.render.d.mts`
6. `grep -n "runWithSession\|manipulateData\|retrievePagesInfo\|renderSvg(\|renderCanvas(\|getSourceLoc" node_modules/@myriaddreamin/typst.ts/dist/esm/renderer.d.mts`
7. `ls -l node_modules/@myriaddreamin/typst-ts-web-compiler/pkg node_modules/@myriaddreamin/typst-ts-renderer/pkg`
8. `grep -n "jsdelivr" node_modules/@myriaddreamin/typst.ts/dist/esm/options.init.mjs`
9. Read `loadFonts` in `options.init.mjs` and the loader it calls. Write down whether lazy fonts use synchronous XHR, and what the `LazyFont` object looks like.
10. `grep -rn "createTypstFontBuilder\|getFontInfo" node_modules/@myriaddreamin/typst.ts/dist/esm/*.d.mts`
11. `grep -n "new Function" node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/*.mjs node_modules/@myriaddreamin/typst-ts-renderer/pkg/*.mjs`
