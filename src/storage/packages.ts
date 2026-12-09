import type { IDBPDatabase } from 'idb';
import { LIMITS, TIMING } from '../core/constants';
import { packageUrl, type PackageSpec, specString } from '../core/packages-scan';
import type { PackageScan } from '../core/tar';
import type { PackageEntry } from '../core/types';
import { canStoreBlobs } from './blobs';
import type { MudrakSchema, StoredPackageEntry } from './db';

// Typst Universe packages kept in IndexedDB (spec §6.4, §15). Like files, the tarball is a Blob, or
// its bytes where the browser refuses to store Blobs (./blobs); readers always get a Blob.

export type { PackageScan };

export interface PackageCache {
  get(key: string): Promise<PackageEntry | undefined>;   // key is specKey(...)
  has(key: string): Promise<boolean>;
  put(entry: Omit<PackageEntry, 'fetchedAt' | 'lastUsedAt'>, now: number): Promise<PackageEntry>;
  touch(key: string, now: number): Promise<void>;
  list(): Promise<PackageEntry[]>;
  remove(key: string): Promise<void>;
}

function fromStored(stored: StoredPackageEntry): PackageEntry {
  return { ...stored, tarGz: stored.tarGz instanceof Blob ? stored.tarGz : new Blob([stored.tarGz]) };
}

export function createPackageCache(db: IDBPDatabase<MudrakSchema>, opts: { blobs?: boolean } = {}): PackageCache {
  let blobsKept: Promise<boolean> | null = opts.blobs === undefined ? null : Promise.resolve(opts.blobs);
  return {
    async get(key) {
      const stored = await db.get('packages', key);
      return stored && fromStored(stored);
    },
    async has(key) {
      return (await db.getKey('packages', key)) !== undefined;
    },
    async put(entry, now) {
      const kept = await (blobsKept ??= canStoreBlobs(db));
      const stored: StoredPackageEntry = { ...entry, tarGz: kept ? entry.tarGz : await entry.tarGz.arrayBuffer(), fetchedAt: now, lastUsedAt: now };
      await db.put('packages', stored);
      return { ...entry, fetchedAt: now, lastUsedAt: now };
    },
    async touch(key, now) {
      const tx = db.transaction('packages', 'readwrite');
      const stored = await tx.store.get(key);
      if (stored) await tx.store.put({ ...stored, lastUsedAt: now });
      await tx.done;
    },
    async list() {
      return (await db.getAll('packages')).map(fromStored);
    },
    remove: key => db.delete('packages', key),
  };
}

export class PackageFetchError extends Error {
  constructor(readonly spec: string, readonly reason: 'not-found' | 'too-large' | 'unsafe' | 'network') {
    super(`${spec}: ${reason}`);
    this.name = 'PackageFetchError';
  }
}

// The only way a package is downloaded. The size limit is checked on the header first and again on the
// bytes actually read, and a package with an unsafe path is refused before anything can store it.
export async function fetchPackage(
  spec: PackageSpec,
  deps: { fetch: typeof fetch; scan(tarGz: ArrayBuffer): Promise<PackageScan> },
): Promise<{ tarGz: Blob; scan: PackageScan }> {
  const label = specString(spec);
  const chunks = await download(label, packageUrl(spec), deps.fetch);
  const tarGz = new Blob(chunks as BlobPart[]);
  // The scan gets a copy it may transfer away; the Blob keeps the bytes.
  let scan: PackageScan;
  try {
    scan = await deps.scan(await tarGz.arrayBuffer());
  } catch {
    throw new PackageFetchError(label, 'network');
  }
  if (scan.unsafe.length > 0) throw new PackageFetchError(label, 'unsafe');
  return { tarGz, scan };
}

// The bytes of one package. A stalled connection (lie-fi, a captive portal) would otherwise keep the
// compile that asked for the package waiting: no progress for TIMING.packageStallMs, no answer or no
// new bytes, aborts the request and fails as 'network'. The limit is on the gaps, not the whole
// download, so a large package on a slow link that keeps arriving still finishes.
async function download(label: string, url: string, get: typeof fetch): Promise<Uint8Array[]> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<never>((_, reject) => {
    abort.signal.addEventListener('abort', () => reject(new PackageFetchError(label, 'network')), { once: true });
  });
  stalled.catch(() => undefined);
  const progress = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(), TIMING.packageStallMs);
  };
  progress();
  try {
    let response: Response;
    try {
      // Unbound: browsers throw "Illegal invocation" when fetch is called as a method of another object.
      response = await Promise.race([get(url, { signal: abort.signal }), stalled]);
    } catch {
      throw new PackageFetchError(label, 'network');
    }
    if (response.status === 404) throw new PackageFetchError(label, 'not-found');
    if (!response.ok) throw new PackageFetchError(label, 'network');
    if (Number(response.headers.get('content-length')) > LIMITS.packageMaxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new PackageFetchError(label, 'too-large');
    }

    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body?.getReader();
    try {
      while (reader) {
        const { done, value } = await Promise.race([reader.read(), stalled]);
        if (done) break;
        progress();
        size += value.byteLength;
        if (size > LIMITS.packageMaxBytes) throw new PackageFetchError(label, 'too-large');
        chunks.push(value);
      }
    } catch (err) {
      await reader?.cancel().catch(() => undefined);
      throw err instanceof PackageFetchError ? err : new PackageFetchError(label, 'network');
    }
    return chunks;
  } finally {
    clearTimeout(timer);
  }
}
