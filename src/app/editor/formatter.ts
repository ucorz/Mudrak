import wasmUrl from '@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.wasm?url';

// The Typst formatter (spec §9.1): typstyle 0.15.3, loaded on first use. The package's entry imports
// its .wasm as an ES module, which Vite doesn't support without a plugin, so the app instantiates the
// .wasm itself with the package's glue as the import object (DECISIONS.md, M4-T05). The service
// worker keeps the .wasm in its tools cache (M4-C1), so formatting works offline.

const CONFIG = { tab_spaces: 2, max_width: 100 } as const;

async function load(): Promise<(text: string) => string> {
  const glue = await import('@typstyle/typstyle-wasm-bundler/typstyle_wasm_bg.js');
  // The whole glue module is the import object: the .wasm imports dozens of its `__wbg_*` functions,
  // which typstyle.d.ts doesn't list. TypeScript gives a module namespace a `default` key, so it isn't
  // a ModuleImports by type, though it is one at run time.
  const imports = { './typstyle_wasm_bg.js': glue as unknown as WebAssembly.ModuleImports };
  const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl), imports);
  glue.__wbg_set_wasm(instance.exports);
  (instance.exports.__wbindgen_start as () => void)();
  return text => glue.format(text, CONFIG);
}

// The same promise on every call while it loads and once it has loaded. A load that failed (offline
// before the .wasm was cached) is tried again on the next call instead of failing for the whole visit.
let loading: Promise<(text: string) => string> | null = null;

export function loadFormatter(): Promise<(text: string) => string> {
  loading ??= load().catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}
