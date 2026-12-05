import { beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for the typst.ts compiler whose runWithWorld behaves like 0.8.0-rc4's
// (esm/compiler.mjs): it frees the world after the callback returns, with no try/finally, so a
// callback that throws leaks the world.
const state = vi.hoisted(() => ({
  freed: 0,
  snapshots: 0,
  compileResult: { hasError: false, diagnostics: [] as unknown[] } as { hasError: boolean; diagnostics: unknown[] },
  vectorThrows: false,
}));

vi.mock('@myriaddreamin/typst.ts/compiler', () => ({
  createTypstCompiler: () => ({
    init: async () => undefined,
    resetShadow: () => undefined,
    addSource: () => undefined,
    mapShadow: () => undefined,
    unmapShadow: () => undefined,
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
  }),
}));

const { createEngineCompiler } = await import('./compiler');

const error = { package: '', path: '/main.typ', severity: 'error', range: '0:0-0:1', message: 'unknown variable: x' };

describe('engine compiler', () => {
  beforeEach(() => {
    state.freed = 0;
    state.snapshots = 0;
    state.compileResult = { hasError: false, diagnostics: [] };
    state.vectorThrows = false;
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
});
