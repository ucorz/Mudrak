import { beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';

// A stand-in for the typst.ts compiler whose runWithWorld behaves like 0.8.0-rc4's
// (esm/compiler.mjs): it frees the world after the callback returns, with no try/finally, so a
// callback that throws leaks the world. Each compiler made is recorded: the fonts its init loaded,
// the files put into it, and whether its WASM compiler (the driver's `compiler` field) was freed.
interface Made { fonts: unknown[]; files: string[]; freed: number }
const state = vi.hoisted(() => ({
  freed: 0,
  snapshots: 0,
  compileResult: { hasError: false, diagnostics: [] as unknown[] } as { hasError: boolean; diagnostics: unknown[] },
  vectorThrows: false,
  initFailures: 0,
  made: [] as Made[],
  // evictCache is new in 0.8.x; null makes a compiler without it (0.7.0).
  evicted: [] as number[] | null,
}));

vi.mock('@myriaddreamin/typst.ts/compiler', () => ({
  createTypstCompiler: () => {
    const made: Made = { fonts: [], files: [], freed: 0 };
    state.made.push(made);
    return {
      ...(state.evicted ? { evictCache: async (maxAge: number) => { state.evicted?.push(maxAge); } } : {}),
      compiler: { free: () => { made.freed += 1; } },
      async init(opts: { beforeBuild?: ((mark: undefined, ctx: unknown) => Promise<void>)[] }) {
        if (state.initFailures > 0) {
          state.initFailures -= 1;
          throw new Error('init failed');
        }
        const ctx = {
          ref: { loadFonts: async (_builder: unknown, fonts: unknown[]) => { made.fonts.push(...fonts); }, setFetcher: () => undefined },
          builder: { set_access_model: () => undefined, set_package_registry: () => undefined },
        };
        for (const fn of opts.beforeBuild ?? []) await fn(undefined, ctx);
      },
      resetShadow: () => { made.files = []; },
      addSource: (path: string) => { made.files.push(path); },
      mapShadow: (path: string) => { made.files.push(path); },
      unmapShadow: (path: string) => { made.files = made.files.filter(p => p !== path); },
      async runWithWorld(_options: unknown, cb: (world: unknown) => Promise<unknown>) {
        state.snapshots += 1;
        const world = {
          compile: async () => state.compileResult,
          vector: async () => {
            if (state.vectorThrows) throw new Error('vector failed');
            return { result: new Uint8Array([1]), diagnostics: [] };
          },
          query: async () => ['0.15.1'],
        };
        const result = await cb(world);
        state.freed += 1;
        return result;
      },
    };
  },
}));

const { createEngineCompiler } = await import('./compiler');

const error = { package: '', path: '/main.typ', severity: 'error', range: '0:0-0:1', message: 'unknown variable: x' };
const font = (...bytes: number[]) => new Uint8Array(bytes).buffer;
const fontBytes = (made: Made) => made.fonts.map(f => (f instanceof Uint8Array ? [...f] : f));

describe('engine compiler', () => {
  beforeEach(() => {
    state.freed = 0;
    state.snapshots = 0;
    state.compileResult = { hasError: false, diagnostics: [] };
    state.vectorThrows = false;
    state.initFailures = 0;
    state.made = [];
    state.evicted = [];
  });

  it('a query on a document with errors frees the world', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    state.compileResult = { hasError: true, diagnostics: [error] };
    await expect(compiler.query('main.typ', '<v>', 'value')).rejects.toThrow('Query failed: unknown variable: x');
    expect(state.freed).toBe(state.snapshots);
  });

  it('a compile that throws frees the world', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    state.vectorThrows = true;
    await expect(compiler.compile('main.typ')).rejects.toThrow('vector failed');
    expect(state.freed).toBe(state.snapshots);
  });

  it('a successful query returns the value and frees the world', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    await expect(compiler.query('main.typ', '<v>', 'value')).resolves.toEqual(['0.15.1']);
    expect(state.freed).toBe(1);
  });

  // M3-T08 (spec §6.5): memoized results stay in WASM memory until evicted.
  it('evicts the cache (maxAge 30) after every 20th successful compile', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    state.compileResult = { hasError: true, diagnostics: [error] };
    for (let i = 0; i < 5; i++) await compiler.compile('main.typ');
    state.compileResult = { hasError: false, diagnostics: [] };
    for (let i = 0; i < 19; i++) await compiler.compile('main.typ');
    expect(state.evicted).toEqual([]);
    await compiler.compile('main.typ');
    expect(state.evicted).toEqual([30]);
    for (let i = 0; i < 20; i++) await compiler.compile('main.typ');
    expect(state.evicted).toEqual([30, 30]);
  });

  it('compiles without evicting when the engine has no evictCache', async () => {
    state.evicted = null;
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    for (let i = 0; i < 20; i++) await expect(compiler.compile('main.typ')).resolves.toMatchObject({ missingPackages: [] });
  });
});

// M3-T07: fonts can only be added when a compiler initialises, so a project with a different font
// key gets a new compiler with the default fonts plus its own, and the project files put back.
describe('font key', () => {
  beforeEach(() => {
    state.initFailures = 0;
    state.made = [];
  });

  it('a different key starts a new compiler with the fonts, frees the old one and puts the files back', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    compiler.openProject([{ path: 'main.typ', text: '= A' }], [], { key: '', data: [] });
    await compiler.compile('main.typ');
    expect(state.made).toHaveLength(1);

    compiler.openProject([{ path: 'main.typ', text: '= B' }, { path: 'fonts/a.otf', bytes: font(1, 2) }], [], { key: 'fonts/a.otf:h', data: [font(1, 2)] });
    compiler.updateFile({ path: 'b.typ', text: 'b' });
    await compiler.compile('main.typ');
    expect(state.made).toHaveLength(2);
    expect(state.made[0].freed).toBe(1);
    expect(fontBytes(state.made[1])).toEqual([[1, 2]]);
    expect(state.made[1].files.sort()).toEqual(['/b.typ', '/fonts/a.otf', '/main.typ']);
  });

  it('the same key keeps the compiler and its fonts', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    compiler.openProject([{ path: 'main.typ', text: '= A' }], [], { key: 'k', data: [font(7)] });
    await compiler.compile('main.typ');
    compiler.openProject([{ path: 'main.typ', text: '= B' }], [], { key: 'k', data: [font(7)] });
    await compiler.compile('main.typ');
    expect(state.made).toHaveLength(2);
    expect(fontBytes(state.made[1])).toEqual([[7]]);
    expect(state.made[1].freed).toBe(0);
    expect(state.made[1].files).toEqual(['/main.typ']);
  });

  it('an open without fonts keeps the fonts the engine has', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    compiler.openProject([{ path: 'main.typ', text: '= A' }], [], { key: 'k', data: [font(7)] });
    await compiler.compile('main.typ');
    compiler.openProject([{ path: 'main.typ', text: '= B' }]);
    await compiler.compile('main.typ');
    expect(state.made).toHaveLength(2);
  });

  it('a rebuild that fails is tried again on the next request', async () => {
    const compiler = await createEngineCompiler('module.wasm', async () => undefined);
    compiler.openProject([{ path: 'main.typ', text: '= A' }], [], { key: 'k', data: [font(3)] });
    state.initFailures = 1;
    await expect(compiler.compile('main.typ')).rejects.toThrow('init failed');
    await expect(compiler.compile('main.typ')).resolves.toMatchObject({ missingPackages: [] });
    expect(state.made).toHaveLength(3);
    expect(state.made[0].freed).toBe(1);
    expect(fontBytes(state.made[2])).toEqual([[3]]);
    expect(state.made[2].files).toEqual(['/main.typ']);
  });
});
