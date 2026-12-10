// The typstyle glue (M4-T05). The package's own types describe its entry, which this app doesn't
// import (it imports the .wasm as an ES module); these are the two glue exports the app uses, checked
// in node_modules/@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.js (0.15.3).
declare module '@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.js' {
  export function __wbg_set_wasm(exports: WebAssembly.Exports): void;
  export function format(text: string, config: { tab_spaces?: number; max_width?: number }): string;
}
