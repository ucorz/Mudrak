import { LIMITS } from '../core/constants';
import { MSG } from '../core/messages';
import { resolveClosure } from '../core/package-closure';
import { parseSpec, scanPackageSpecs, specKey } from '../core/packages-scan';
import type { PackageEntry } from '../core/types';
import type { CompileResult, EngineClient } from '../engine/client';
import type { PackageBlob } from '../engine/protocol';
import type { ZipClient } from '../import/zip-client';
import { isStorageFull } from '../storage/errors';
import { fetchPackage, PackageFetchError, type PackageCache } from '../storage/packages';

// The page's half of packages (spec §6.4). When a project opens, the cached packages its texts need
// (with the packages those need, from their stored imports) go to the engine with it. After a compile,
// the specs the engine missed are fetched from Typst Universe when the browser is online and automatic
// downloads are on, stored, sent to the engine, and the page compiles again. The worker never fetches.

export interface PackagesLoop {
  blobsFor(texts: string[]): Promise<PackageBlob[]>;            // cached closure for openProject
  onCompiled(r: CompileResult): Promise<'recompile' | 'done'>;
}

const failureText = (spec: string, err: unknown) => {
  if (!(err instanceof PackageFetchError)) return isStorageFull(err) ? MSG.storageFull : MSG.storageBlocked;
  if (err.reason === 'too-large') return MSG.packageTooLarge(spec);
  if (err.reason === 'unsafe') return MSG.packageUnsafe(spec);
  return MSG.packageFetchFailed(spec);
};

export function createPackagesLoop(deps: {
  cache: PackageCache; engine: Pick<EngineClient, 'addPackage'>; zip: Pick<ZipClient, 'scanPackage'>;
  fetch: typeof fetch; online(): boolean; autoDownload(): boolean; now(): number; onMessage(text: string): void;
}): PackagesLoop {
  // What the engine holds since the project was last opened in it ('@preview/…' → stored size). A new
  // engine (after a restart) starts from blobsFor again.
  let sent = new Map<string, number>();
  const failed = new Set<string>();   // not fetched again in this page
  const sentBytes = () => [...sent.values()].reduce((sum, size) => sum + size, 0);

  const send = async (found: Map<string, PackageEntry>, specs: string[], touch: (spec: string) => boolean) => {
    const blobs: PackageBlob[] = [];
    for (const spec of specs) {
      const entry = found.get(spec);
      if (!entry || sent.has(spec)) continue;
      // A stored Blob can fail to read (NotReadableError, a lost IndexedDB connection); that package
      // is left out and the others still go.
      const tarGz = await entry.tarGz.arrayBuffer().catch(() => null);
      if (!tarGz) continue;
      sent.set(spec, entry.size);
      blobs.push({ spec: entry.spec, tarGz });
      if (touch(spec)) await deps.cache.touch(entry.spec, deps.now()).catch(() => undefined);
    }
    return blobs;
  };
  // A dependency the engine already holds is left out of the walk, so the limits count each package once.
  const closure = (roots: string[], found: Map<string, PackageEntry>, get: (spec: string) => Promise<PackageEntry | null>) =>
    resolveClosure(roots, {
      async load(spec) {
        const entry = await get(spec);
        if (!entry) return { imports: [], bytes: 0 };
        found.set(spec, entry);
        return { imports: entry.imports.filter(dep => !sent.has(dep)), bytes: entry.size };
      },
      maxPackages: LIMITS.packagesPerProject - sent.size,
      maxBytes: LIMITS.packageBytesPerProject - sentBytes(),
    });
  const cached = async (spec: string) => {
    const parsed = parseSpec(spec);
    return (parsed && (await deps.cache.get(specKey(parsed)))) || null;
  };

  return {
    async blobsFor(texts) {
      sent = new Map();
      const roots = [...new Set(texts.flatMap(scanPackageSpecs))];
      const found = new Map<string, PackageEntry>();
      const walk = await closure(roots, found, cached);
      if (walk.stoppedAt) deps.onMessage(MSG.packageLimit);
      return send(found, walk.specs, () => true);
    },

    async onCompiled(r) {
      const missing = [...new Set(r.missingPackages)].filter(spec => parseSpec(spec) && !sent.has(spec));
      if (missing.length === 0) return 'done';
      const fetched = new Set<string>();
      // "Downloading …" is cleared at the end unless something else was said after it.
      let noteShown = false;
      const say = (text: string, note = false) => {
        noteShown = note;
        deps.onMessage(text);
      };
      const obtain = async (spec: string): Promise<PackageEntry | null> => {
        const parsed = parseSpec(spec);
        const entry = await cached(spec);
        if (entry || !parsed || failed.has(spec) || !deps.online() || !deps.autoDownload()) return entry;
        say(MSG.packageDownloading(spec), true);
        let got: Awaited<ReturnType<typeof fetchPackage>>;
        try {
          got = await fetchPackage(parsed, { fetch: deps.fetch, scan: tarGz => deps.zip.scanPackage(tarGz) });
        } catch (err) {
          failed.add(spec);
          say(failureText(spec, err));
          return null;
        }
        fetched.add(spec);
        const fresh = { spec: specKey(parsed), tarGz: got.tarGz, size: got.tarGz.size, imports: got.scan.imports };
        // A package that can't be stored still serves this page.
        return deps.cache.put(fresh, deps.now()).catch((err: unknown) => {
          say(failureText(spec, err));
          return { ...fresh, fetchedAt: deps.now(), lastUsedAt: deps.now() };
        });
      };
      const found = new Map<string, PackageEntry>();
      const walk = await closure(missing, found, obtain);
      if (walk.stoppedAt) say(MSG.packageLimit);
      const blobs = await send(found, walk.specs, spec => !fetched.has(spec));
      for (const pkg of blobs) deps.engine.addPackage(pkg);
      if (noteShown) deps.onMessage('');
      return blobs.length > 0 ? 'recompile' : 'done';
    },
  };
}
