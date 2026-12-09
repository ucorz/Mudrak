import { describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../core/constants';
import { MSG } from '../core/messages';
import type { PackageEntry } from '../core/types';
import type { CompileResult } from '../engine/client';
import type { PackageBlob } from '../engine/protocol';
import type { PackageCache, PackageScan } from '../storage/packages';
import { createPackagesLoop } from './packages-loop';

const enc = new TextEncoder();
const dec = new TextDecoder();
const URL_OF = (name: string, version = '1.0.0') => `https://packages.typst.org/preview/${name}-${version}.tar.gz`;

function memoryCache(): PackageCache & { touched: string[]; entries: Map<string, PackageEntry> } {
  const entries = new Map<string, PackageEntry>();
  const touched: string[] = [];
  return {
    entries, touched,
    get: async key => entries.get(key),
    has: async key => entries.has(key),
    async put(entry, now) {
      const stored = { ...entry, fetchedAt: now, lastUsedAt: now };
      entries.set(entry.spec, stored);
      return stored;
    },
    async touch(key) { touched.push(key); },
    list: async () => [...entries.values()],
    async remove(key) { entries.delete(key); },
  };
}
const cached = (cache: ReturnType<typeof memoryCache>, key: string, imports: string[] = []) =>
  cache.entries.set(key, { spec: key, tarGz: new Blob([enc.encode(key)]), size: 10, imports, fetchedAt: 1, lastUsedAt: 1 });

// The fake registry answers each URL with its own URL as the body, so the fake scan knows which
// package it reads; `imports` maps a package name to the specs its .typ files import.
function setup(opts: { online?: boolean; auto?: boolean; imports?: Record<string, string[]>; status?: Record<string, number>; unsafe?: string[] } = {}) {
  const cache = memoryCache();
  const sent: PackageBlob[] = [];
  const messages: string[] = [];
  const fetched: string[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    fetched.push(url);
    return new Response(enc.encode(url), { status: opts.status?.[url] ?? 200 });
  }) as unknown as typeof fetch;
  const scanPackage = vi.fn(async (tarGz: ArrayBuffer): Promise<PackageScan> => {
    const name = /preview\/([a-z0-9-]+)-/.exec(dec.decode(tarGz))?.[1] ?? '';
    return { imports: opts.imports?.[name] ?? [], unpackedBytes: 10, unsafe: opts.unsafe?.includes(name) ? ['../x'] : [] };
  });
  const loop = createPackagesLoop({
    cache, engine: { addPackage: pkg => { sent.push(pkg); } }, zip: { scanPackage }, fetch: fetchFn,
    online: () => opts.online ?? true, autoDownload: () => opts.auto ?? true, now: () => 1000, onMessage: text => { messages.push(text); },
  });
  return { loop, cache, sent, messages, fetched };
}
const compiled = (missingPackages: string[]): CompileResult => ({ ok: false, ms: 1, pages: [], diagnostics: [], missingPackages });

describe('packages loop', () => {
  it('fetches a missing package, stores it, sends it and asks for a recompile', async () => {
    const { loop, cache, sent, messages, fetched } = setup({ imports: { hello: [] } });
    expect(await loop.onCompiled(compiled(['@preview/hello:0.1.0']))).toBe('recompile');
    expect(fetched).toEqual([URL_OF('hello', '0.1.0')]);
    const stored = cache.entries.get('preview/hello/0.1.0');
    expect(stored).toMatchObject({ spec: 'preview/hello/0.1.0', imports: [], fetchedAt: 1000 });
    expect(sent.map(p => p.spec)).toEqual(['preview/hello/0.1.0']);
    expect(dec.decode(sent[0].tarGz)).toBe(URL_OF('hello', '0.1.0'));
    expect(messages[0]).toBe(MSG.packageDownloading('@preview/hello:0.1.0'));
    // The download note goes once the packages are in.
    expect(messages.at(-1)).toBe('');
  });

  it('prefetch stores a package and its imports without sending anything to the engine', async () => {
    const { loop, cache, sent, fetched } = setup({ imports: { a: ['@preview/b:1.0.0'] } });
    expect(await loop.prefetch(['#import "@preview/a:1.0.0"'])).toEqual({ fetched: 2, missing: [] });
    expect(fetched).toEqual([URL_OF('a'), URL_OF('b')]);
    expect([...cache.entries.keys()].sort()).toEqual(['preview/a/1.0.0', 'preview/b/1.0.0']);
    expect(sent).toEqual([]);
  });

  it('prefetch honours the automatic-download setting unless forced, and never offline', async () => {
    const off = setup({ auto: false });
    expect(await off.loop.prefetch(['@preview/a:1.0.0'])).toEqual({ fetched: 0, missing: ['@preview/a:1.0.0'] });
    expect(off.fetched).toEqual([]);
    expect(await off.loop.prefetch(['@preview/a:1.0.0'], { force: true })).toEqual({ fetched: 1, missing: [] });
    const offline = setup({ online: false });
    expect(await offline.loop.prefetch(['@preview/a:1.0.0'], { force: true })).toEqual({ fetched: 0, missing: ['@preview/a:1.0.0'] });
    expect(offline.fetched).toEqual([]);
  });

  it('fetches nothing offline or with automatic downloads off', async () => {
    for (const opts of [{ online: false }, { auto: false }]) {
      const { loop, sent, fetched } = setup(opts);
      expect(await loop.onCompiled(compiled(['@preview/hello:0.1.0']))).toBe('done');
      expect(fetched).toEqual([]);
      expect(sent).toEqual([]);
    }
  });

  it('does not fetch a spec again in the same session after it failed', async () => {
    const { loop, fetched, messages, cache } = setup({ status: { [URL_OF('nope')]: 404 } });
    expect(await loop.onCompiled(compiled(['@preview/nope:1.0.0']))).toBe('done');
    expect(await loop.onCompiled(compiled(['@preview/nope:1.0.0']))).toBe('done');
    expect(fetched).toEqual([URL_OF('nope')]);
    expect(messages).toContain(MSG.packageFetchFailed('@preview/nope:1.0.0'));
    expect(cache.entries.size).toBe(0);
  });

  it('refuses an unsafe package and stores nothing', async () => {
    const { loop, cache, sent, messages } = setup({ unsafe: ['evil'] });
    expect(await loop.onCompiled(compiled(['@preview/evil:1.0.0']))).toBe('done');
    expect(cache.entries.size).toBe(0);
    expect(sent).toEqual([]);
    expect(messages.at(-1)).toBe(MSG.packageUnsafe('@preview/evil:1.0.0'));
  });

  it("fetches a fetched package's dependencies too", async () => {
    const { loop, sent, fetched } = setup({ imports: { a: ['@preview/b:1.0.0'], b: ['@preview/c:1.0.0', '@preview/a:1.0.0'] } });
    expect(await loop.onCompiled(compiled(['@preview/a:1.0.0']))).toBe('recompile');
    expect(fetched).toEqual([URL_OF('a'), URL_OF('b'), URL_OF('c')]);
    expect(sent.map(p => p.spec)).toEqual(['preview/a/1.0.0', 'preview/b/1.0.0', 'preview/c/1.0.0']);
  });

  it('stops at the package limit and says so', async () => {
    const many = Array.from({ length: LIMITS.packagesPerProject + 10 }, (_, i) => `@preview/p${i}:1.0.0`);
    const { loop, sent, fetched, messages } = setup({ imports: { a: many } });
    expect(await loop.onCompiled(compiled(['@preview/a:1.0.0']))).toBe('recompile');
    expect(fetched).toHaveLength(LIMITS.packagesPerProject);
    expect(sent).toHaveLength(LIMITS.packagesPerProject);
    expect(messages.at(-1)).toBe(MSG.packageLimit);
  });

  it('sends a cached package the engine is missing without fetching it, and touches it', async () => {
    const { loop, cache, sent, fetched } = setup();
    cached(cache, 'preview/hello/0.1.0');
    expect(await loop.onCompiled(compiled(['@preview/hello:0.1.0']))).toBe('recompile');
    expect(fetched).toEqual([]);
    expect(sent.map(p => p.spec)).toEqual(['preview/hello/0.1.0']);
    expect(cache.touched).toEqual(['preview/hello/0.1.0']);
    // Sent and still missing (a package the engine can't read): no endless recompiles.
    expect(await loop.onCompiled(compiled(['@preview/hello:0.1.0']))).toBe('done');
    expect(await loop.onCompiled(compiled([]))).toBe('done');
  });

  it('leaves out a cached package whose bytes cannot be read, and sends the rest', async () => {
    const { loop, cache, sent } = setup();
    cached(cache, 'preview/a/1.0.0');
    cached(cache, 'preview/b/1.0.0');
    const broken = cache.entries.get('preview/a/1.0.0')!;
    cache.entries.set('preview/a/1.0.0', { ...broken, tarGz: { arrayBuffer: () => Promise.reject(new Error('NotReadableError')) } as unknown as Blob });
    const blobs = await loop.blobsFor(['#import "@preview/a:1.0.0"\n#import "@preview/b:1.0.0"']);
    expect(blobs.map(b => b.spec)).toEqual(['preview/b/1.0.0']);
    expect(await loop.onCompiled(compiled(['@preview/a:1.0.0']))).toBe('done');
    expect(sent).toEqual([]);
  });

  it('blobsFor returns the cached closure of the imports in the texts', async () => {
    const { loop, cache, fetched } = setup();
    cached(cache, 'preview/a/1.0.0', ['@preview/b:1.0.0', '@preview/c:1.0.0']);
    cached(cache, 'preview/b/1.0.0');
    cached(cache, 'preview/z/1.0.0');
    const blobs = await loop.blobsFor(['= Doc\n#import "@preview/a:1.0.0": *', 'no imports']);
    expect(blobs.map(b => b.spec)).toEqual(['preview/a/1.0.0', 'preview/b/1.0.0']);
    expect(dec.decode(blobs[1].tarGz)).toBe('preview/b/1.0.0');
    expect(cache.touched).toEqual(['preview/a/1.0.0', 'preview/b/1.0.0']);
    expect(fetched).toEqual([]);
    // What blobsFor sent isn't sent again when the engine reports it.
    expect(await loop.onCompiled(compiled(['@preview/b:1.0.0']))).toBe('done');
  });
});
