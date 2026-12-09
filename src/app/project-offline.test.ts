import { describe, expect, it, vi } from 'vitest';
import type { PackageEntry } from '../core/types';
import type { PackageCache } from '../storage/packages';
import { makeAvailableOffline, missingPackagesFor } from './project-offline';

const entry = (spec: string, imports: string[]): PackageEntry =>
  ({ spec, tarGz: new Blob(['x']), size: 1, imports, fetchedAt: 1, lastUsedAt: 1 });
const cacheOf = (entries: PackageEntry[]): Pick<PackageCache, 'get'> => ({ get: async key => entries.find(e => e.spec === key) });

describe('missingPackagesFor', () => {
  it('lists the uncached packages in the closure', async () => {
    const cache = cacheOf([entry('preview/a/1.0.0', ['@preview/b:1.0.0'])]);
    expect(await missingPackagesFor(['#import "@preview/a:1.0.0"'], cache)).toEqual(['@preview/b:1.0.0']);
  });

  it('is empty when there are no packages or all are cached', async () => {
    expect(await missingPackagesFor(['= Hi'], cacheOf([]))).toEqual([]);
    expect(await missingPackagesFor(['#import "@preview/a:1.0.0"'], cacheOf([entry('preview/a/1.0.0', [])]))).toEqual([]);
  });
});

describe('makeAvailableOffline', () => {
  const store = { listFiles: async () => [{ path: 'main.typ', text: '#import "@preview/a:1.0.0"' }, { path: 'x.png', blob: new Blob(['b']) }] };
  it('fetches the project texts through the loop and warms when something arrived', async () => {
    const prefetch = vi.fn(async () => ({ fetched: 1, missing: [] as string[] }));
    const warm = vi.fn();
    const result = await makeAvailableOffline('p1', { store: store as never, loop: { prefetch } as never, warm });
    expect(prefetch).toHaveBeenCalledWith(['#import "@preview/a:1.0.0"'], { force: true });
    expect(result).toEqual({ fetched: 1, missing: [] });
    expect(warm).toHaveBeenCalledOnce();
  });
});
