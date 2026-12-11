# Third-party notices

Mudrak's own code is under the terms in [`LICENSE`](LICENSE). The site also ships the packages, fonts and data below, each under its own licence. Their licence texts ship with the site:

- the bundled packages, Lato included: `public/LICENSES/third-party.txt`, at <https://ucorz.github.io/Mudrak/LICENSES/third-party.txt> (written by `npm run notices` from each package's own licence file, and linked from the about page)
- default fonts: `public/fonts/LICENSES/`
- font packs (Chinese and emoji): `public/font-packs/LICENSES/`
- codex: `public/LICENSES/codex-Apache-2.0.txt`

Mudrak is an independent project and is not affiliated with Typst GmbH.

## Runtime packages

These are the packages bundled into the site: the `dependencies` in `package.json` and every package they pull in. `npm run notices` writes this table from each package's own `package.json`; don't edit it by hand.

<!-- notices:start -->
| Package | Version | Licence | Source |
|---|---|---|---|
| `@codemirror/autocomplete` | 6.20.4 | MIT | <https://code.haverbeke.berlin/codemirror/autocomplete> |
| `@codemirror/commands` | 6.11.2 | MIT | <https://code.haverbeke.berlin/codemirror/commands> |
| `@codemirror/language` | 6.13.1 | MIT | <https://code.haverbeke.berlin/codemirror/language> |
| `@codemirror/lint` | 6.9.8 | MIT | <https://code.haverbeke.berlin/codemirror/lint> |
| `@codemirror/merge` | 6.13.0 | MIT | <https://code.haverbeke.berlin/codemirror/merge> |
| `@codemirror/search` | 6.7.3 | MIT | <https://code.haverbeke.berlin/codemirror/search> |
| `@codemirror/state` | 6.7.6 | MIT | <https://code.haverbeke.berlin/codemirror/state> |
| `@codemirror/streamparser` | 6.0.0 | MIT | <https://code.haverbeke.berlin/codemirror/streamparser> |
| `@codemirror/view` | 6.44.2 | MIT | <https://code.haverbeke.berlin/codemirror/view> |
| `@fontsource/lato` | 5.3.0 | OFL-1.1 | <https://github.com/fontsource/font-files> |
| `@lezer/common` | 1.5.7 | MIT | <https://code.haverbeke.berlin/lezer/common> |
| `@lezer/highlight` | 1.2.5 | MIT | <https://code.haverbeke.berlin/lezer/highlight> |
| `@lezer/lr` | 1.4.13 | MIT | <https://code.haverbeke.berlin/lezer/lr> |
| `@marijn/find-cluster-break` | 1.0.4 | MIT | <https://code.haverbeke.berlin/marijn/find-cluster-break> |
| `@myriaddreamin/typst-ts-renderer` | 0.8.0-rc4 | Apache-2.0 | <https://github.com/Myriad-Dreamin/typst.ts> |
| `@myriaddreamin/typst-ts-web-compiler` | 0.8.0-rc4 | Apache-2.0 | <https://github.com/Myriad-Dreamin/typst.ts> |
| `@myriaddreamin/typst.ts` | 0.8.0-rc4 | Apache-2.0 | <https://github.com/Myriad-Dreamin/typst.ts> |
| `@typstyle/typstyle-wasm-bundler` | 0.15.3 | Apache-2.0 | <https://github.com/typstyle-rs/typstyle> |
| `codemirror-lang-typst` | 0.6.0 | Apache-2.0 | <https://github.com/kxxt/codemirror-lang-typst> |
| `crelt` | 1.0.7 | MIT | <https://code.haverbeke.berlin/marijn/crelt> |
| `fake-indexeddb` | 6.2.9 | Apache-2.0 | <https://github.com/dumbmatter/fakeIndexedDB> |
| `fflate` | 0.8.3 | MIT | <https://github.com/101arrowz/fflate> |
| `idb` | 7.1.1 | ISC | <https://github.com/jakearchibald/idb> |
| `idb` | 8.0.4 | ISC | <https://github.com/jakearchibald/idb> |
| `style-mod` | 4.1.5 | MIT | <https://code.haverbeke.berlin/marijn/style-mod> |
| `w3c-keyname` | 2.2.8 | MIT | <https://github.com/marijnh/w3c-keyname> |
<!-- notices:end -->

Notes on what's inside some of them:

- `@myriaddreamin/typst.ts`, `@myriaddreamin/typst-ts-web-compiler` and `@myriaddreamin/typst-ts-renderer` are typst.ts (Apache-2.0). The two WebAssembly files contain the Typst compiler (Apache-2.0, by Typst GmbH and contributors) and the Rust crates it builds on, under their own permissive licences (mostly MIT and Apache-2.0).
- `@typstyle/typstyle-wasm-bundler` is typstyle (Apache-2.0), the code formatter, also as WebAssembly.
- `@fontsource/lato` holds the Lato font files, which are under the SIL OFL 1.1 (below), not under the package's code licence.
- `fake-indexeddb` loads only when the browser's IndexedDB can't be opened (blocked by a setting or a private mode). It then keeps projects in memory for that visit, and the page warns that nothing is kept.

## Fonts

| Font | Files | Licence | Licence text | From |
|---|---|---|---|---|
| Libertinus Serif | `fonts/LibertinusSerif-*.otf` | SIL OFL 1.1 | `public/fonts/LICENSES/OFL-Libertinus.txt` | typst-assets v0.15.1 |
| New Computer Modern | `fonts/NewCM10-*.otf`, `fonts/NewCMMath-*.otf` | GUST Font License | `public/fonts/LICENSES/GUST-NewCM.txt` | typst-assets v0.15.1 |
| DejaVu Sans Mono | `fonts/DejaVuSansMono*.ttf` | Bitstream Vera licence (DejaVu's changes are in the public domain; glyphs from Arev under the Arev licence) | `public/fonts/LICENSES/DejaVu.txt` | typst-assets v0.15.1 |
| Noto Sans SC | `font-packs/NotoSansSC-Regular.otf` | SIL OFL 1.1 | `public/font-packs/LICENSES/OFL-NotoSansCJK.txt` | notofonts/noto-cjk Sans2.004 |
| Noto Serif SC | `font-packs/NotoSerifSC-Regular.otf` | SIL OFL 1.1 | `public/font-packs/LICENSES/OFL-NotoSerifCJK.txt` | notofonts/noto-cjk Serif2.003 |
| Noto Color Emoji | `font-packs/NotoColorEmoji.ttf` | SIL OFL 1.1 | `public/font-packs/LICENSES/OFL-NotoColorEmoji.txt` | googlefonts/noto-emoji v2.051 |
| Lato (the app's own text, not documents) | bundled from `@fontsource/lato` 5.3.0 | SIL OFL 1.1 | `node_modules/@fontsource/lato/LICENSE` | fontsource |

The first three are Typst's own default fonts, so documents look the same as with the Typst command line. The font packs download only when a document needs them.

## Data

| What | Where in Mudrak | Licence | Licence text |
|---|---|---|---|
| codex 0.3.0, Typst's symbol names (1,189 symbols) | `src/app/editor/symbols.json`, used by the symbol picker and completion | Apache-2.0 | `public/LICENSES/codex-Apache-2.0.txt` |

## Services

Mudrak downloads Typst packages from packages.typst.org, run by Typst GmbH, when a document imports one. Each package carries its own licence, shown on its page in Typst Universe. Google Drive sync uses Google's sign-in library, loaded from accounts.google.com once you click "Connect Google Drive" (and on later visits until you click "Disconnect"); Google's terms apply to it.
