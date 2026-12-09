import { describe, expect, it, vi } from 'vitest';
import { MSG } from '../core/messages';
import type { OfflineInputs } from '../core/offline-state';
import type { PackageEntry, Project } from '../core/types';
import type { PackageCache } from '../storage/packages';
import { createProjectOffline, makeAvailableOffline, missingPackagesFor, offlineVerdict } from './project-offline';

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

// Review M3 (Minor 3): spec §7.3 counts a project offline-ready only when the app's own caches are
// complete too, but the switcher badge and the import report said "Offline ready" as soon as the
// packages were stored, during the warm-up or with no service worker at all. They now agree with the
// status bar (offlineState).
type App = Pick<OfflineInputs, 'swActive' | 'warm'>;
const warmDone = { done: 18, total: 18 };

describe('offlineVerdict', () => {
  const status = (missing: string[]) => ({ specs: ['@preview/a:1.0.0'], missing });
  it('is offline-ready only when the service worker holds the app, as the status bar says', () => {
    expect(offlineVerdict(status([]), { swActive: true, warm: warmDone })).toBe(MSG.offlineReady);
    expect(offlineVerdict(status([]), { swActive: false, warm: warmDone })).toBeNull();
    expect(offlineVerdict(status([]), { swActive: true, warm: null })).toBeNull();
    expect(offlineVerdict(status([]), { swActive: true, warm: { done: 9, total: 18 } })).toBe(MSG.offlinePreparing(50));
  });

  it('names the missing packages whatever the app, and says nothing for a project without packages', () => {
    expect(offlineVerdict(status(['@preview/a:1.0.0']), { swActive: false, warm: null })).toBe(MSG.offlineNeedsPackages(1));
    expect(offlineVerdict({ specs: [], missing: [] }, { swActive: true, warm: warmDone })).toBeNull();
  });
});

describe('createProjectOffline', () => {
  const project = (id: string, updatedAt = 1) => ({ id, updatedAt }) as unknown as Project;
  const make = (o: { cache?: Pick<PackageCache, 'get'>; app?: () => App }) => createProjectOffline({
    store: { listFiles: async () => [{ path: 'main.typ', text: '#import "@preview/a:1.0.0"' }] } as never,
    cache: o.cache ?? cacheOf([entry('preview/a/1.0.0', [])]),
    loop: { prefetch: vi.fn(async () => ({ fetched: 0, missing: [] as string[] })) } as never,
    projectId: 'p1', warm: () => undefined, online: () => false, autoDownload: () => true, onMissing: () => undefined,
    app: o.app ?? (() => ({ swActive: false, warm: null })),
  });

  it('the switcher badge says offline-ready only once the app works offline, and follows it', async () => {
    let app: App = { swActive: false, warm: null };
    const offline = make({ app: () => app });
    expect(await offline.badge(project('p2'))).toBeNull();
    app = { swActive: true, warm: warmDone };
    expect(await offline.badge(project('p2'))).toBe(MSG.offlineReady);
  });

  it('the import report gets the same verdict as the badge', async () => {
    expect(await make({}).afterImport('p2')).toEqual({ specs: ['@preview/a:1.0.0'], missing: [], verdict: null });
    expect((await make({ app: () => ({ swActive: true, warm: warmDone }) }).afterImport('p2'))?.verdict).toBe(MSG.offlineReady);
  });

  // Review M3 (Minor 5): the files were stored, but a package cache that failed to read after the
  // import made the whole import read as a storage failure, with no report.
  it('a package cache that fails after an import leaves the report without packages, not failed', async () => {
    const broken = { get: async () => { throw new Error('Connection to Indexed Database server lost'); } };
    await expect(make({ cache: broken }).afterImport('p2')).resolves.toBeUndefined();
  });
});
