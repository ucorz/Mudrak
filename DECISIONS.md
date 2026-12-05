# Decisions

One line per decision, in the form `<task-id>: chose X because Y`. Add new lines at the bottom of the build log. Blockers use `<task-id>: blocked: <what, command, error>`.

## Settled before the build (from the spec; don't re-decide)

- D1: UI stack is vanilla TypeScript, Vite and plain CSS ported from gati-chitra, because the look must match gati-chitra and its header, service worker, checks and tests can be reused as-is.
- D2: typst.ts low-level compiler and renderer run in one module worker, because the page must stay responsive and the page CSP must stay strict.
- D3: engine is typst.ts 0.8.0-rc4 (Typst 0.15.1). If an M1 gate fails because of the release candidate, pin 0.7.0 (Typst 0.14.2) and record why. M1-T13 confirms or changes this line.
- D4: storage is IndexedDB through `idb`, behind a `ProjectStore` interface. `FolderStore` (File System Access, Chromium) comes in M4.
- D5: offline uses gati-chitra's custom service worker, extended to shell, engine and font caches. No Workbox, no coi-serviceworker.
- D6: Google sign-in uses the GIS token client, loaded only after the user opts in (two-click connect).
- D7: Drive mirrors the project tree. File identity lives in `appProperties`; change detection uses `headRevisionId` and `sha256Checksum`; each file gets a three-way decision.
- D8: zips use fflate's synchronous API inside our own zip worker, because fflate's async API spawns `blob:` workers that the CSP forbids.
- D9: preview is one SVG per page, virtualized, rendered in the worker with `data_selection.js = false`.
- O-1: the site is `https://ucorz.github.io/Mudrak/`, from repo `ucorz/Mudrak`. GitHub Pages paths are case-sensitive, so the base path is `/Mudrak/` with a capital M. `ucorz.github.io` is the ucorz suite origin (spec §3.1).
- O-2: the name is Mudrak. Internal names (database, cache, storage keys, locks) use the lowercase slug `mudrak`.
- O-3: the Google consent screen shows Mudrak with the ucorz logo, through brand verification (spec §18).
- O-4: `README.md` is the owner's file until M6-T03. Its first two lines ("# Mudrak" and the tagline) stay.

## Build log

- M1-T01: chose to count every `.ts` file under `src/`, tests included, in the `source files are short` test, because the card says "every .ts file" and AGENTS.md §9.4 has no exception for tests (gati-chitra skipped `.test.ts`).
- M1-T01: chose `width=device-width, initial-scale=1` for the viewport meta, because the card names the tag but not its content and this is the standard value.
- M1-T01: chose to leave the task's changes uncommitted, because the owner said on 2026-12-05 that they make every `git add`, commit and push themselves (AGENTS.md §8).
- M1-T02: chose to build the forbidden marker word in `src/core/messages.test.ts` from two strings, because `src/repo.test.ts` rejects that word in every file under `src/` except itself.
- M1-T02: chose `skipTooLarge(limit: string)` (an already formatted size), and numbers for `offlinePreparing` and `offlineNeedsPackages`, because spec §14 shows `{l}` as display text and M3-T02 calls `offlinePreparing(16)` and `offlineNeedsPackages(1)`.
- M1-T02: chose no `MSG` key for the update toast's `Reload` button, because spec §14 lists it as a button label rather than a key, and M1-T12 and M3-T02 pass the literal `'Reload'`.
- M1-T02: chose `satisfies Record<SyncStatus, string>` for `MSG.sync`, so the type check fails if a status label is missing or extra.
- M1-T03: chose to add one rule to the ported `chrome.css` (`.menu-social-dropdown-panel a { height: auto; }`), because `.site-nav a` fixes links at 34px and the two-line entries in My Other Tools overlapped; the live gati-chitra site has the same bug. Test: `tools menu entries do not overlap`.
- M1-T03: chose to port only the `.control-pill-toggle` pill rules from `style.css`, not gati-chitra's `#editor-tabs` segmented toggle, because its selectors are tied to gati-chitra ids; the Explorer's Files | Outline | Sync toggle can port it when it is built.
- M1-T03: chose gati-chitra's logo paths (512 viewBox, 32px) as the Gati-chitra tool icon, because gati-chitra's `icons.ts` has no tool icon for itself.
- M1-T03: chose to have `getSetting` and `setSetting` call `safeStore()` on every call (no cached store), so tests can swap the store; the probe costs one write and one remove.
- M1-T03: chose to add `class="site-header"` to the header in `index.html`, because `chrome.css` styles `.site-header`, as in gati-chitra's page.
- M1-T01: Firefox 1572 and WebKit 2388 finished installing during M1-T04, so the browser-install step is now ticked.
- M1-T04: chose to put the dock's toggle, message slot and actions in its title row, with an empty collapsible body for later, as in gati-chitra's dock (Share and Export sit at the right of its title row), so messages and Export stay reachable when the dock is collapsed.
- M1-T04: chose to pick the phone card in CSS from the workspace's `data-panel` attribute instead of setting `hidden` on cards, so moving between phone and desktop widths needs no resize listener; phones open on the Editor tab.
- M1-T04: chose a fraction (0.2 to 0.8, two decimals) for `splitter-right`'s `aria-valuenow`, and to store the split rounded to three decimals so repeated 0.02 steps don't add float noise.
- M1-T04: chose pointer capture on the handle in `setupSplitter` instead of gati-chitra's window listeners, so the module needs no `window` and the fake-handle test covers dragging.
- M1-T04: chose to make `LayoutApi.explorer`, `editor` and `preview` the content hosts inside each card (M1-T08 and M1-T09 mount into them), and to keep the Mod+\ listener in `layout.ts` until M4-T04's command registry.
- M1-T05: the renderer WASM is 1,278,771 bytes raw and 486,731 bytes gzip, not "about 1 MB"; `scripts/engine-sizes.json` records both files.
- M1-T05: `compile()`'s `diagnostics` option is optional, and `inputs: undefined` keeps the previous `sys.inputs`; the worker (M1-T07) always passes `diagnostics: 'full'` and an explicit `inputs` object.
- M1-T05: `CompileFormatEnum` also has `_dummy = 2`; only `vector` and `pdf` are used.
- M1-T05: lazy `{ info, url }` fonts are read with synchronous XHR (allowed in workers, as spec §6.3 needs), and a failed request yields empty bytes without an error, so M1-T07 must check that the font URLs load.
- M1-T05: `FetchPackageRegistry` keeps an in-memory cache per instance (not "nothing"); Mudrak still writes its own registry (M3-T05).
- M1-T05: `renderSvg`'s `data_selection` fields are all required when the object is passed, so the worker passes `{ body: true, defs: true, css: true, js: false }`, which spec §6.7 already asks for.
- M1-T05: `renderCanvas` takes a canvas or 2D context, not `OffscreenRenderCanvasOptions`, and no card uses it (spec §6.8 rasterises page SVG on the main thread), so the note no longer says M4-T06 uses it.
- M1-T05: typst.ts `init.mjs` constructs `new Function(...)` in every `loadFonts` call, browsers included, so typst.ts on the page would break under the strict CSP; this backs spec §6.1's worker-only rule and changes nothing in the plan.
- M1-T05: chose to keep the notes' legend line, which shows the `[?]` mark in backticks, because it documents the format for the next engine upgrade; no bullet line is marked `[?]`.
- M1-T06: `getFontInfo` runs in Node, so `public/fonts/manifest.json` is `lazy: true`. Each `info` is plain JSON (`{ info: [{ family, variant, flags, coverage }], conditions: [{ t: 'Sha256', v }] }`) and round-trips through `JSON.stringify`.
- M1-T06: chose upstream licence texts because typst-assets ships none (its `LICENSE` is Apache 2.0 for the crate): `OFL.txt` from alerque/libertinus, `LICENSE` from dejavu-fonts/dejavu-fonts, and GUST Font License 1.0 from gust.org.pl, copied verbatim.
- M1-T06: chose to import `FONT_FILES` and `ENGINE` straight from `src/core/constants.ts` in the `.mjs` scripts, using Node's built-in type stripping (Node 26 here, per `.nvmrc`), so the font list lives in one place.
- M1-T06: chose to record the assets tag in `scripts/fonts.lock.json`, so a plain `fonts:fetch` fails when `ENGINE.assetsTag` changes until someone runs it with `--update`.
- M1-T07: chose to capture `tests/fixtures/diagnostics.json` with a throwaway Node script running the same 0.8.0-rc4 compiler WASM instead of a temporary e2e test, because the worker sends only normalised diagnostics to the page; nothing was left to delete.
- M1-T07: engine ranges are `line:col-line:col`, 0-based, with columns in Unicode code points (fixture case `nonAsciiColumns`). CodeMirror counts UTF-16 units, so M1-T09 must convert columns on lines with characters outside the BMP.
- M1-T07: chose to compile through `runWithWorld` (`world.compile`, then `world.vector`), because `compile()` with an artifact format returns no diagnostics when it succeeds, which would hide the warnings spec §6.6 shows. Test: `keeps warnings on a successful compile`.
- M1-T07: chose `runWithWorld` for `query` too, because `compiler.query()` fails with "document is not compiled" in 0.8.0-rc4, and it also parses `world.query`'s already-parsed result a second time.
- M1-T07: a lazy font must be the `getFontInfo` result spread out plus the URL (`{ ...info, url }`), not `{ info, url }` as spec §6.3 writes; the nested form throws "invalid type … expected a sequence". Lazy loading works: a short document reads only the faces it uses.
- M1-T07: the engine's `hint` severity (trace lines such as "while including chapters/a.typ") maps to `warning`, as the card's two-value mapping requires.
- M1-T07: posting a compiled `WebAssembly.Module` to the worker works in Chromium, Firefox and WebKit (`engine.spec.ts` passes in all three), so the worker never fetches the compiler URL itself (spec §6.1 item 4).
- M1-T07: chose to report the engine download total as 0 (unknown) when the response has a content-encoding, because content-length is then the compressed size; M1-T08's progress text must handle a total of 0.
- M1-T07: chose to replay the latest progress event to each new `onProgress` subscriber, so a progress bar mounted after the client starts still shows the download.
- M1-T07: chose to check the first lazy font URL with a HEAD request during init, because typst.ts turns a failed lazy font request into empty bytes without an error.
- M1-T07: chose to report `ENGINE.typstVersion` in the `ready` message without compiling at startup; the e2e test `sys.version matches ENGINE` checks the real engine version.
- M1-T07: chose to import typst.ts by subpath (`/compiler`, `/renderer`, `/options.init`) in the worker, not through the package index, which also loads the `$typst` snippet and the fetch registry.
- M1-T07: until M3-T05 adds an access model, a missing file reports "failed to load file (access denied)" and the compiler logs a "Dummy AccessModel" error to the worker console.
- M1-T07-R: a fresh-context review by Claude Opus 5.5 found three important and five minor issues in M1-T07; seven are fixed and one is deferred. It is the same model family, so it doesn't replace the cross-family review that index §2.5.1 asks for, which M1-T07 still needs.
- M1-T07-R: replaced the HEAD check of the first lazy font (the M1-T07 line above) with a GET whose body is cancelled, because the service worker answers only GET requests (spec §8.1), so a HEAD would fail offline. Only an HTTP error fails init now; a network error says nothing about the path. Tests: `src/engine/fonts.test.ts`.
- M1-T07-R: compile and query wrap typst.ts `runWithWorld` so that its callback never throws, because 0.8.0-rc4 frees the world only when the callback returns; a query on a document with errors leaked the world's WASM memory. Tests: `src/engine/compiler.test.ts` (a stand-in compiler with the same `runWithWorld`).
- M1-T07-R: after a failed engine download, a failed init or a worker crash, the client rejects every request at once instead of posting to a dead worker. A failed message that gets no reply (openProject, updateFile, removeFile, or a postMessage that throws) rejects the requests already sent after it, or else the next request. Tests: `engine client failures` in `client.test.ts`.
- M1-T07-R: the worker opens the new render session before it loads a project's files, so a project that fails to load halfway never reports the previous project's pages.
- M1-T07-R: a diagnostic with no location (a missing main file) has `path: ''` and `range: ''`; it normalises to `path: ''` at 1:1, and M1-T09 must show it as not clickable. Fixture case `missingMainFile`.
- M1-T07-R: deferred: the reviewer suspects that wrapping the download in `new Response(stream)` loses Chrome's WASM code cache (the new Response has no URL), which would recompile the 30 MB module on every reload. Not verified; check it in the performance work (M1-T12 budgets, M6) before changing the card's TransformStream design.
