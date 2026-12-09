import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, TIMING } from '../core/constants';
import { parseSpec, specKey } from '../core/packages-scan';
import { openMudrakDb } from './db';
import { createPackageCache, fetchPackage, PackageFetchError, type PackageScan } from './packages';

let n = 0;
const freshDb = () => openMudrakDb(`mudrak-pkg-${(n += 1)}-${Math.random()}`);
const spec = parseSpec('@preview/hello:0.1.0')!;
const okScan: PackageScan = { imports: ['@preview/dep:1.0.0'], unpackedBytes: 5, unsafe: [] };
const bytes = new Uint8Array([1, 2, 3, 4]);

const respond = (init: ResponseInit, body: BodyInit | null = bytes, extra: Record<string, string> = {}) =>
  (async () => new Response(body, { ...init, headers: { ...extra } })) as typeof fetch;
const readBlob = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

describe('package cache', () => {
  it('put then get round-trips the blob, size and imports', async () => {
    const cache = createPackageCache(await freshDb());
    const put = await cache.put({ spec: specKey(spec), tarGz: new Blob([bytes]), size: 4, imports: ['@preview/dep:1.0.0'] }, 100);
    expect(put.fetchedAt).toBe(100);
    expect(put.lastUsedAt).toBe(100);
    const got = await cache.get(specKey(spec));
    expect(got?.size).toBe(4);
    expect(got?.imports).toEqual(['@preview/dep:1.0.0']);
    expect(await readBlob(got!.tarGz)).toEqual([1, 2, 3, 4]);
    expect(await cache.has(specKey(spec))).toBe(true);
    expect(await cache.has('preview/none/1.0.0')).toBe(false);
  });

  it('touch, list and remove', async () => {
    const cache = createPackageCache(await freshDb());
    await cache.put({ spec: 'preview/a/1.0.0', tarGz: new Blob([bytes]), size: 4, imports: [] }, 1);
    await cache.touch('preview/a/1.0.0', 50);
    await cache.touch('preview/missing/1.0.0', 50);
    const listed = await cache.list();
    expect(listed.map(e => [e.spec, e.lastUsedAt, e.fetchedAt])).toEqual([['preview/a/1.0.0', 50, 1]]);
    await cache.remove('preview/a/1.0.0');
    expect(await cache.list()).toEqual([]);
  });

  it('stores bytes where Blobs are refused, and still returns a Blob', async () => {
    const db = await freshDb();
    const cache = createPackageCache(db, { blobs: false });
    await cache.put({ spec: 'preview/a/1.0.0', tarGz: new Blob([bytes]), size: 4, imports: [] }, 1);
    const raw = await db.get('packages', 'preview/a/1.0.0');
    expect(raw?.tarGz).toBeInstanceOf(ArrayBuffer);
    const got = await cache.get('preview/a/1.0.0');
    expect(got?.tarGz).toBeInstanceOf(Blob);
    expect(await readBlob(got!.tarGz)).toEqual([1, 2, 3, 4]);
    expect(await readBlob((await cache.list())[0].tarGz)).toEqual([1, 2, 3, 4]);
  });
});

describe('fetchPackage', () => {
  const scan = async () => okScan;
  const reason = async (fetchFn: typeof fetch, scanFn: (b: ArrayBuffer) => Promise<PackageScan> = scan) => {
    const err = await fetchPackage(spec, { fetch: fetchFn, scan: scanFn }).catch(e => e);
    expect(err).toBeInstanceOf(PackageFetchError);
    return (err as PackageFetchError).reason;
  };

  it('returns the blob and the scan', async () => {
    const result = await fetchPackage(spec, { fetch: respond({ status: 200 }), scan });
    expect(await readBlob(result.tarGz)).toEqual([1, 2, 3, 4]);
    expect(result.scan).toEqual(okScan);
  });

  it('calls fetch unbound, as browsers require', async () => {
    const deps = {
      fetch: function (this: unknown) {
        if (this !== undefined) throw new TypeError('Illegal invocation');
        return Promise.resolve(new Response(bytes));
      } as typeof fetch,
      scan,
    };
    expect((await fetchPackage(spec, deps)).scan).toEqual(okScan);
  });

  it('requests the registry url', async () => {
    let url = '';
    await fetchPackage(spec, { fetch: (async (u: RequestInfo | URL) => { url = String(u); return new Response(bytes); }) as typeof fetch, scan });
    expect(url).toBe('https://packages.typst.org/preview/hello-0.1.0.tar.gz');
  });

  it('not-found on 404', async () => {
    expect(await reason(respond({ status: 404 }))).toBe('not-found');
  });

  it('too-large from content-length, without reading the body', async () => {
    let read = false;
    const body = new ReadableStream({ pull() { read = true; } }, { highWaterMark: 0 });
    expect(await reason(respond({ status: 200 }, body, { 'content-length': String(LIMITS.packageMaxBytes + 1) }))).toBe('too-large');
    expect(read).toBe(false);
  });

  it('too-large when the streamed body passes the limit', async () => {
    const chunk = new Uint8Array(LIMITS.packageMaxBytes / 2 + 1);
    const body = new ReadableStream<Uint8Array>({
      start(c) { c.enqueue(chunk); c.enqueue(chunk); c.close(); },
    });
    expect(await reason(respond({ status: 200 }, body))).toBe('too-large');
  });

  it('network when fetch rejects, or the server fails', async () => {
    expect(await reason((async () => { throw new TypeError('offline'); }) as typeof fetch)).toBe('network');
    expect(await reason(respond({ status: 503 }))).toBe('network');
  });

  it('rejects a package with an unsafe path', async () => {
    const db = await freshDb();
    const cache = createPackageCache(db);
    expect(await reason(respond({ status: 200 }), async () => ({ ...okScan, unsafe: ['../x'] }))).toBe('unsafe');
    expect(await cache.list()).toEqual([]);
  });

  it('network when the scan fails to read the archive', async () => {
    expect(await reason(respond({ status: 200 }), async () => { throw new Error('bad gzip'); })).toBe('network');
  });
});

// Review M3 (Minor 1): a stalled connection (lie-fi, a captive portal) never ended a download, and the
// compile that asked for it held the one compile slot with it. No progress for TIMING.packageStallMs
// (no answer, or no new bytes) fails the download as 'network'; a slow one that keeps coming is kept.
describe('fetchPackage on a stalled network', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const scan = async () => okScan;
  const settle = (p: Promise<unknown>) => {
    const state: { done: boolean; value?: unknown } = { done: false };
    p.then(value => { state.done = true; state.value = value; }, (err: unknown) => { state.done = true; state.value = err; });
    return state;
  };

  it('network when the registry never answers, and the request is aborted', async () => {
    let signal: AbortSignal | null | undefined;
    const fetchFn = ((_url: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal;
      return new Promise<Response>(() => undefined);
    }) as typeof fetch;
    const state = settle(fetchPackage(spec, { fetch: fetchFn, scan }));
    await vi.advanceTimersByTimeAsync(TIMING.packageStallMs - 1);
    expect(state.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.done).toBe(true);
    expect(state.value).toBeInstanceOf(PackageFetchError);
    expect((state.value as PackageFetchError).reason).toBe('network');
    expect(signal?.aborted).toBe(true);
  });

  it('network when the bytes stop coming, without scanning what came', async () => {
    const scanned = vi.fn(scan);
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes); } });
    const state = settle(fetchPackage(spec, { fetch: respond({ status: 200 }, body), scan: scanned }));
    await vi.advanceTimersByTimeAsync(TIMING.packageStallMs);
    expect(state.done).toBe(true);
    expect((state.value as PackageFetchError).reason).toBe('network');
    expect(scanned).not.toHaveBeenCalled();
  });

  it('keeps a slow download whose bytes keep coming', async () => {
    const stream: { c?: ReadableStreamDefaultController<Uint8Array> } = {};
    const body = new ReadableStream<Uint8Array>({ start(c) { stream.c = c; } });
    const state = settle(fetchPackage(spec, { fetch: respond({ status: 200 }, body), scan }));
    for (const byte of [7, 8, 9]) {
      await vi.advanceTimersByTimeAsync(TIMING.packageStallMs - 1);
      stream.c?.enqueue(new Uint8Array([byte]));
    }
    stream.c?.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(true);
    expect(await readBlob((state.value as { tarGz: Blob }).tarGz)).toEqual([7, 8, 9]);
  });
});
