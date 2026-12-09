import { readFileSync } from 'node:fs';
import { gzipSync } from 'fflate';
import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { loadFonts } from '@myriaddreamin/typst.ts/options.init';
import { describe, expect, it, vi } from 'vitest';
import { createEngineCompiler } from './compiler';
import { createCachedRegistry, type ResolveContextLike } from './registry';

const enc = new TextEncoder();
const dec = new TextDecoder();
const fixture = () => new Uint8Array(readFileSync('tests/fixtures/packages/preview-hello-0.1.0.tar.gz')).buffer;

// A ustar member and an archive, built in memory (as in src/core/tar.test.ts).
function member(name: string, text: string, type = '0'): Uint8Array {
  const body = enc.encode(text);
  const header = new Uint8Array(512);
  header.set(enc.encode(name).subarray(0, 100), 0);
  header.set(enc.encode(`${body.length.toString(8).padStart(11, '0')}\0`), 124);
  header[156] = type.charCodeAt(0);
  const out = new Uint8Array(512 + Math.ceil(body.length / 512) * 512);
  out.set(header);
  out.set(body, 512);
  return out;
}
function tarGz(...parts: Uint8Array[]): ArrayBuffer {
  const tar = new Uint8Array(parts.reduce((n, p) => n + p.length, 0) + 1024);
  let at = 0;
  for (const p of parts) { tar.set(p, at); at += p.length; }
  return gzipSync(tar).buffer as ArrayBuffer;
}

function setup() {
  const inserted: { path: string; text: string }[] = [];
  const registry = createCachedRegistry({ insertFile: (path, data) => { inserted.push({ path, text: dec.decode(data) }); } });
  // The registry reads tarballs itself (one parser for checking and extracting); the engine's untar is never used.
  const ctx: ResolveContextLike = { untar: vi.fn() };
  return { registry, inserted, ctx };
}
const hello = { namespace: 'preview', name: 'hello', version: '0.1.0' };

describe('cached registry', () => {
  it('an added package resolves to its folder and inserts its files', () => {
    const { registry, inserted, ctx } = setup();
    registry.add({ spec: 'preview/hello/0.1.0', tarGz: fixture() });
    expect(registry.resolve(hello, ctx)).toBe('/@memory/packages/preview/hello/0.1.0');
    expect(inserted.map(f => f.path).sort()).toEqual([
      '/@memory/packages/preview/hello/0.1.0/lib.typ',
      '/@memory/packages/preview/hello/0.1.0/typst.toml',
    ]);
    expect(inserted.find(f => f.path.endsWith('lib.typ'))?.text).toBe('#let hello(name) = [Hello, #name!]\n');
    expect(ctx.untar).not.toHaveBeenCalled();
    expect(registry.takeMisses()).toEqual([]);
  });

  it('a second resolve of the same spec does not extract again', () => {
    const { registry, inserted, ctx } = setup();
    registry.add({ spec: 'preview/hello/0.1.0', tarGz: fixture() });
    registry.resolve(hello, ctx);
    expect(registry.resolve(hello, ctx)).toBe('/@memory/packages/preview/hello/0.1.0');
    expect(inserted).toHaveLength(2);
  });

  it('skips an entry `../x` and keeps the rest', () => {
    const { registry, inserted, ctx } = setup();
    registry.add({ spec: 'preview/hello/0.1.0', tarGz: tarGz(member('lib.typ', 'a'), member('../x', 'evil'), member('typst.toml', 't')) });
    expect(registry.resolve(hello, ctx)).toBe('/@memory/packages/preview/hello/0.1.0');
    expect(inserted.map(f => f.path).sort()).toEqual([
      '/@memory/packages/preview/hello/0.1.0/lib.typ',
      '/@memory/packages/preview/hello/0.1.0/typst.toml',
    ]);
  });

  it('loads a path longer than 100 bytes under its full name', () => {
    const { registry, inserted, ctx } = setup();
    const long = `${'deep/'.repeat(25)}util.typ`;
    registry.add({ spec: 'preview/hello/0.1.0', tarGz: tarGz(member('././@LongLink', `${long}\0`, 'L'), member(long, 'u')) });
    registry.resolve(hello, ctx);
    expect(inserted.map(f => f.path)).toEqual([`/@memory/packages/preview/hello/0.1.0/${long}`]);
  });

  it('an unknown spec returns undefined and is reported once by takeMisses', () => {
    const { registry, ctx } = setup();
    expect(registry.resolve({ namespace: 'preview', name: 'nope', version: '1.0.0' }, ctx)).toBeUndefined();
    expect(registry.takeMisses()).toEqual(['@preview/nope:1.0.0']);
    expect(registry.takeMisses()).toEqual([]);
  });

  it('ignores other namespaces and malformed keys', () => {
    const { registry, ctx } = setup();
    registry.add({ spec: 'local/hello/0.1.0', tarGz: fixture() });
    expect(registry.resolve({ namespace: 'local', name: 'hello', version: '0.1.0' }, ctx)).toBeUndefined();
    expect(registry.takeMisses()).toEqual([]);
  });

  it('treats a tarball it cannot read as missing', () => {
    const { registry, inserted, ctx } = setup();
    registry.add({ spec: 'preview/hello/0.1.0', tarGz: new Uint8Array([1, 2, 3]).buffer });
    expect(registry.resolve(hello, ctx)).toBeUndefined();
    expect(inserted).toEqual([]);
    expect(registry.takeMisses()).toEqual(['@preview/hello:0.1.0']);
  });
});

// The real compiler WASM, in Node: it asks the registry once per spec and remembers a miss for its
// whole life, so the engine must still report the miss later and start a new compiler once the
// package arrives.
describe('the registry in the real compiler', () => {
  const wasm = 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm';
  const make = () => createEngineCompiler(
    new WebAssembly.Module(readFileSync(wasm)),
    loadFonts([new Uint8Array(readFileSync('public/fonts/LibertinusSerif-Regular.otf'))]),
  );
  const doc = { path: 'main.typ', text: '#import "@preview/hello:0.1.0": hello\n#hello("Typst")\n' };

  it('reports a miss on every compile until the package is added, then compiles', async () => {
    const compiler = await make();
    compiler.openProject([doc]);
    const first = await compiler.compile('main.typ');
    expect(first.result).toBeUndefined();
    expect(first.missingPackages).toEqual(['@preview/hello:0.1.0']);
    expect(first.diagnostics.map(d => d.message)).toEqual(['package not found (searched for @preview/hello:0.1.0)']);
    expect((await compiler.compile('main.typ')).missingPackages).toEqual(['@preview/hello:0.1.0']);

    compiler.updateFile({ path: 'img.svg', bytes: enc.encode('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>').buffer as ArrayBuffer });
    compiler.updateFile({ path: 'main.typ', text: `${doc.text}#image("img.svg")\n` });
    compiler.addPackage({ spec: 'preview/hello/0.1.0', tarGz: fixture() });
    const after = await compiler.compile('main.typ');
    expect(after.diagnostics).toEqual([]);
    expect(after.missingPackages).toEqual([]);
    expect(after.result?.byteLength).toBeGreaterThan(0);
  }, 30_000);

  it('a package sent with the project compiles at once, and an import removed stops being reported', async () => {
    const compiler = await make();
    compiler.openProject([doc], [{ spec: 'preview/hello/0.1.0', tarGz: fixture() }]);
    const out = await compiler.compile('main.typ');
    expect(out.diagnostics).toEqual([]);
    expect(out.missingPackages).toEqual([]);

    compiler.updateFile({ path: 'main.typ', text: '#import "@preview/nope:1.0.0": *\n' });
    expect((await compiler.compile('main.typ')).missingPackages).toEqual(['@preview/nope:1.0.0']);
    compiler.updateFile({ path: 'main.typ', text: '= Fine\n' });
    expect((await compiler.compile('main.typ')).missingPackages).toEqual([]);
  }, 30_000);

  // M3-T08: the engine evicts its cache (maxAge 30) every 20 good compiles. A compile after that may
  // ask the registry again; either way the miss is still reported, and the package loads once it
  // arrives. The driver class is reached through createTypstCompiler._impl (esm/compiler.mjs).
  it('a miss is still reported after a cache eviction, and the package loads when it arrives', async () => {
    const driver = (createTypstCompiler as unknown as { _impl: { prototype: { evictCache(maxAge: number): Promise<void> } } })._impl;
    const evict = vi.spyOn(driver.prototype, 'evictCache');
    try {
      const compiler = await make();
      compiler.openProject([doc]);
      expect((await compiler.compile('main.typ')).missingPackages).toEqual(['@preview/hello:0.1.0']);
      compiler.updateFile({ path: 'main.typ', text: '= Fine\n' });
      for (let i = 0; i < 20; i++) expect((await compiler.compile('main.typ')).result).toBeDefined();
      expect(evict.mock.calls).toEqual([[30]]);

      compiler.updateFile(doc);
      expect((await compiler.compile('main.typ')).missingPackages).toEqual(['@preview/hello:0.1.0']);
      compiler.addPackage({ spec: 'preview/hello/0.1.0', tarGz: fixture() });
      const after = await compiler.compile('main.typ');
      expect(after.diagnostics).toEqual([]);
      expect(after.missingPackages).toEqual([]);
      expect(after.result?.byteLength).toBeGreaterThan(0);
    } finally {
      evict.mockRestore();
    }
  }, 60_000);
});
