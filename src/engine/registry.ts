import { Gunzip } from 'fflate';
import { LIMITS } from '../core/constants';
import { type PackageSpec, specFromKey, specKey, specString } from '../core/packages-scan';
import { normalizeTarPath, readTar, type TarEntry } from '../core/tar';
import type { PackageBlob } from './protocol';

// Mudrak's typst.ts PackageRegistry (spec §6.4), in the worker. It never downloads anything: the page
// sends the tarballs (from IndexedDB, or fetched on a miss), and a spec it doesn't have is recorded
// as a miss for the page to fetch.
//
// It extracts a tarball itself, with readTar, the parser that judged the package before it was stored
// (M3-T04). The engine's own untar takes the raw header name and ignores GNU long-name and pax path
// records, so its paths can differ from the ones that were checked, and a path over 100 bytes would
// arrive cut. So `ctx.untar` is never used.

export interface AccessModelLike { insertFile(path: string, data: Uint8Array, mtime: Date): void }
export interface ResolveContextLike { untar(data: Uint8Array, cb: (path: string, data: Uint8Array, mtime: number) => void): void }
export interface CachedRegistry {
  resolve(spec: PackageSpec, ctx: ResolveContextLike): string | undefined;   // the typst.ts PackageRegistry method
  add(pkg: PackageBlob): void;
  takeMisses(): string[];   // '@preview/name:version' strings missed since the last call
}

const PUSH_BYTES = 64 * 1024;

// fflate's synchronous API only: its async one starts `blob:` workers, which the CSP forbids. The
// output is capped as in the zip worker's scan, so a stored tarball can't inflate without limit.
function gunzip(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const stream = new Gunzip(chunk => {
    size += chunk.byteLength;
    if (size > LIMITS.packageBytesPerProject) throw new Error('The package is larger than it says.');
    chunks.push(chunk);
  });
  for (let at = 0; at < bytes.byteLength; at += PUSH_BYTES) stream.push(bytes.subarray(at, at + PUSH_BYTES), at + PUSH_BYTES >= bytes.byteLength);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function createCachedRegistry(accessModel: AccessModelLike): CachedRegistry {
  const tarballs = new Map<string, ArrayBuffer>();   // specKey → .tar.gz, until first resolved
  const folders = new Map<string, string>();         // specKey → folder its files were inserted under
  const misses = new Set<string>();

  return {
    resolve(spec) {
      // Only Typst Universe packages come from here; for `@local` and others the engine's own
      // "package not found" stands.
      if (spec.namespace !== 'preview') return undefined;
      const key = specKey(spec);
      const done = folders.get(key);
      if (done) return done;
      const tarGz = tarballs.get(key);
      tarballs.delete(key);
      if (!tarGz) {
        misses.add(specString(spec));
        return undefined;
      }
      const folder = `/@memory/packages/${key}`;
      let entries: TarEntry[] = [];
      try {
        entries = readTar(gunzip(new Uint8Array(tarGz))).entries;
      } catch {
        entries = [];
      }
      // A tarball that can't be read, or holds no files (fflate inflates a truncated stream to
      // nothing without an error), is as good as missing; the page reports it.
      if (entries.length === 0) {
        misses.add(specString(spec));
        return undefined;
      }
      const mtime = new Date();
      for (const entry of entries) {
        // readTar returns only safe paths; each is checked again here, where it becomes a file name.
        const path = normalizeTarPath(entry.path);
        if (path !== null) accessModel.insertFile(`${folder}/${path}`, entry.bytes, mtime);
      }
      folders.set(key, folder);
      return folder;
    },
    add(pkg) {
      if (!specFromKey(pkg.spec) || folders.has(pkg.spec)) return;
      tarballs.set(pkg.spec, pkg.tarGz);
    },
    takeMisses() {
      const taken = [...misses];
      misses.clear();
      return taken;
    },
  };
}
