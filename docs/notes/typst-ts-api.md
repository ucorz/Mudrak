# typst.ts API notes (engine 0.8.0-rc4, Typst 0.15.1)

These notes were written on 2026-12-05 from the type definitions of the published npm packages. They exist so agents never guess the engine API. M1-T05 re-checks every line against the installed `node_modules` and marks it.

Marks: `[?]` not yet checked in this repo · `[ok file:line]` checked · `[changed]` differs; the corrected text follows on the next line.

## Packages

- [?] `@myriaddreamin/typst.ts@0.8.0-rc4`: the JS API, in `dist/esm/*.mjs` with `.d.mts` types.
- [?] `@myriaddreamin/typst-ts-web-compiler@0.8.0-rc4`: `pkg/typst_ts_web_compiler_bg.wasm`, 30,167,169 bytes raw, about 10.9 MB gzip.
- [?] `@myriaddreamin/typst-ts-renderer@0.8.0-rc4`: `pkg/typst_ts_renderer_bg.wasm`, about 1 MB raw (0.97 MB in 0.7.0).
- [?] The 0.8.0-rc4 compiler WASM contains `typst-assets-0.15.1`, so it compiles Typst 0.15.1. The 0.7.0 WASM contains `typst-assets-0.14.2` (Typst 0.14.2).
- [?] All three were published on 2026-11-09.

## Compiler (`dist/esm/compiler.d.mts`)

- [?] `createTypstCompiler(): TypstCompiler`
- [?] `compiler.init(options?: Partial<InitOptions>): Promise<void>`
- [?] `InitOptions.getModule: () => WebAssemblyModuleRef | Promise<WebAssemblyModuleRef>`. In `wasm.d.mts`: `WebAssemblyModuleRef = RequestInfo | URL | Response | BufferSource | WebAssembly.Module`. A `WebAssembly.Module` compiled on the page and posted to the worker is accepted.
- [?] `InitOptions.beforeBuild: BeforeBuildFn[]`. The helpers live in `options.init.d.mts`: `disableDefaultFontAssets()`, `loadFonts(fonts, options?)`, `preloadFontAssets(options)`, `preloadSystemFonts(options)`, `withAccessModel(accessModel)` and `withPackageRegistry(registry)`.
- [?] `addSource(path: string, source: string): void`
- [?] `mapShadow(path: string, content: Uint8Array): void`, `unmapShadow(path: string): void`, `resetShadow(): void`, `reset(): Promise<void>`
- [?] `compile(options): Promise<{ result?: Uint8Array; diagnostics?: DiagnosticMessage[] }>`, where options is `{ mainFilePath: string; root?: string; inputs?: Record<string, string>; format?: CompileFormatEnum; diagnostics: 'none' | 'unix' | 'full' }`.
- [?] `CompileFormatEnum { vector = 0, pdf = 1 }`. Vector output is what the renderer loads; PDF output is the export.
- [?] `DiagnosticMessage = { package: string; path: string; severity: string; range: string; message: string }`. The text format of `range` is unknown: M1-T07 captures real samples into `tests/fixtures/diagnostics.json` and writes the parser against them.
- [?] `query({ mainFilePath, selector, field? }): Promise<T>`
- [?] `getSemanticTokens({ mainFilePath, resultId? })` and `getSemanticTokenLegend()`. Not used in v1 (Could).
- [?] `evictCache(maxAge: number)`. New in 0.8.x; 0.7.0 doesn't have it.
- [?] `runWithWorld(...)` and `withIncrementalServer(...)`. Not used in v1.

## Fonts

- [?] The default font URLs in `options.init.mjs` point at `https://cdn.jsdelivr.net/gh/typst/typst-assets@v0.13.1/files/fonts/`, even in 0.8.0-rc4. Mudrak never uses them: always pass `disableDefaultFontAssets()`, and load fonts from `${import.meta.env.BASE_URL}fonts/`.
- [?] `loadFonts(fonts: (string | Uint8Array | LazyFont)[], options?)`. A lazy font is fetched only when a document uses it. Its info comes from the font builder's `getFontInfo`. M1-T05 checks the exact `LazyFont` shape and how the bytes are fetched inside a worker (synchronous XHR or not).
- [?] `createTypstFontBuilder()` provides `init`, `addFontData`, `getFontInfo` and `build`. M1-T06 uses `getFontInfo` in Node to write `public/fonts/manifest.json`.

## Packages (`dist/esm/fs/package.d.mts`, `internal.types.d.mts`)

- [?] `interface PackageRegistry { resolve(spec: PackageSpec, context: PackageResolveContext): string | undefined }`. Resolution is synchronous.
- [?] `PackageSpec = { namespace: string; name: string; version: string }`
- [?] `PackageResolveContext.untar(data: Uint8Array, callback: (path: string, data: Uint8Array, mtime: number) => void): void`. `FetchPackageRegistry` passes the raw `.tar.gz` bytes, so `untar` handles gzip. M1-T05 confirms this.
- [?] `FetchPackageRegistry` downloads from `https://packages.typst.org/preview/<name>-<version>.tar.gz` with synchronous XHR and caches nothing. Mudrak doesn't use it; it writes its own registry (M3-T05).
- [?] `MemoryAccessModel` (`fs/memory.d.mts`) has `insertFile(path, data, mtime)`. `resolve()` returns the directory where the package files were inserted. `FetchPackageRegistry` uses `/@memory/fetch/packages/preview/<name>/<version>`; Mudrak uses `/@memory/packages/<namespace>/<name>/<version>`.

## Renderer (`dist/esm/renderer.d.mts`, `options.render.d.mts`)

- [?] `createTypstRenderer()`, then `renderer.init({ getModule })`.
- [?] `renderer.runWithSession(fn)` or `renderer.runWithSession({ format: 'vector', artifactContent }, fn)`. The session lives as long as `fn`'s promise is pending. To keep one session per open project, return a promise that resolves only when the project closes (the "StackedSession" pattern in the d.ts comments).
- [?] `renderer.manipulateData({ renderSession, action: 'reset' | 'merge', data: Uint8Array })` loads a new vector artifact into the session.
- [?] `session.retrievePagesInfo(): PageInfo[]`, where `PageInfo = { pageOffset: number; width: number; height: number }` in points.
- [?] `renderer.renderSvg({ renderSession, data_selection?: { body?: boolean; defs?: boolean; css?: boolean; js?: boolean }, window?: Rect }): Promise<string>`. Every `data_selection` field defaults to true, so always pass `js: false`.
- [?] `session.getSourceLoc(path: Uint32Array): string | undefined`. This could support preview-to-source jumps later (Could).
- [?] `renderer.renderCanvas(...)` takes `OffscreenRenderCanvasOptions`. M4-T06 uses it for PNG export.
- [?] `renderer.renderDom(...)` needs the DOM, so Mudrak doesn't use it (the renderer runs in a worker).

## Facts about the glue code

- [?] The compiler's wasm-bindgen glue imports `__wbg_new_no_args_*` and `__wbg_new_with_args_*`, which call `new Function(...)`. That's why typst.ts lives only in the worker. A worker loaded from a same-origin URL doesn't inherit the page's `<meta>` CSP, and GitHub Pages can't send a CSP header.
- [?] `wasm-pack-shim.mjs` calls `new Function('m', 'return import(m)')` only on the Node.js path.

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
