// fflate's synchronous streaming reader, renamed so it can't be mistaken for its async unzip function.
import { Gunzip, Unzip as ZipStream, UnzipInflate, unzipSync, zipSync } from 'fflate';
import { LIMITS } from '../core/constants';
import { scanPackageSpecs } from '../core/packages-scan';
import { type PackageScan, readTar } from '../core/tar';
import { checkZipEntries, type ZipLimits, type ZipVerdict } from './zip-guard';

// Zip reading and writing for zip.worker.ts, with fflate's synchronous API only (spec D8): its async
// API starts `blob:` workers, which the CSP forbids. Pure, so Node tests run the same code.

class TooLarge extends Error {}
class TooMany extends Error {}

// fflate's streaming reader recurses about twice per entry within one push, so a whole archive of a
// few thousand entries overflowed the stack (review M2-R); it is fed in slices instead.
const PUSH_BYTES = 16 * 1024;

function concat(chunks: Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

// Two passes. The first reads only the central directory (the filter says no to every entry) and
// judges the declared sizes. The second inflates, counting the bytes that really come out, because a
// crafted archive can declare small sizes, and the entries, because it can hide entries from its
// directory. Directories are skipped.
export function extractZip(bytes: Uint8Array, limits: ZipLimits = LIMITS): { verdict: ZipVerdict; files: { path: string; bytes: Uint8Array }[] } {
  const entries: { name: string; originalSize: number; compressedSize: number }[] = [];
  unzipSync(bytes, {
    filter: f => {
      entries.push({ name: f.name, originalSize: f.originalSize, compressedSize: f.size });
      return false;
    },
  });
  const verdict = checkZipEntries(entries, limits);
  if (!verdict.ok) return { verdict, files: [] };

  const files: { path: string; bytes: Uint8Array }[] = [];
  let total = 0;
  let streamed = 0;
  const stream = new ZipStream(file => {
    streamed += 1;
    if (streamed > entries.length) throw new TooMany(`The archive holds more entries than its directory lists (${entries.length}).`);
    if (file.name.endsWith('/')) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (err, data, final) => {
      if (err) throw err;
      size += data.byteLength;
      total += data.byteLength;
      if (size > limits.maxFileBytes) throw new TooLarge(`${file.name} is larger than it says`);
      if (total > limits.zipMaxTotalBytes) throw new TooLarge('The files are larger than the archive says');
      chunks.push(data);
      if (final) files.push({ path: file.name, bytes: concat(chunks, size) });
    };
    file.start();
  });
  stream.register(UnzipInflate);
  try {
    for (let at = 0; at < bytes.byteLength; at += PUSH_BYTES) stream.push(bytes.subarray(at, at + PUSH_BYTES), at + PUSH_BYTES >= bytes.byteLength);
  } catch (err) {
    if (err instanceof TooLarge) return { verdict: { ok: false, reason: 'too-large', detail: err.message }, files: [] };
    if (err instanceof TooMany) return { verdict: { ok: false, reason: 'too-many-entries', detail: err.message }, files: [] };
    throw err;
  }
  return { verdict, files };
}

export function createZip(files: { path: string; bytes: Uint8Array }[]): Uint8Array {
  return zipSync(Object.fromEntries(files.map(f => [f.path, f.bytes])));
}

// A package's tarball (spec §6.4): inflated with a cap, because a small download can hold gigabytes,
// then read as tar. The imports of every .typ file are collected; the unsafe paths are reported so
// the caller can refuse the package.
export function scanPackageBytes(tarGz: Uint8Array): PackageScan {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const gunzip = new Gunzip(chunk => {
    size += chunk.byteLength;
    if (size > LIMITS.packageBytesPerProject) throw new TooLarge('The package is larger than it says');
    chunks.push(chunk);
  });
  for (let at = 0; at < tarGz.byteLength; at += PUSH_BYTES) gunzip.push(tarGz.subarray(at, at + PUSH_BYTES), at + PUSH_BYTES >= tarGz.byteLength);
  const { entries, unsafe } = readTar(concat(chunks, size));
  const decoder = new TextDecoder();
  const imports = new Set<string>();
  let unpackedBytes = 0;
  for (const entry of entries) {
    unpackedBytes += entry.bytes.byteLength;
    if (entry.path.endsWith('.typ')) for (const spec of scanPackageSpecs(decoder.decode(entry.bytes))) imports.add(spec);
  }
  return { imports: [...imports], unpackedBytes, unsafe };
}

// The worker's messages (zip.worker.ts and zip-client.ts). Buffers travel as transfers, not copies.
export type ZipRequest =
  | { id: number; t: 'extract'; bytes: ArrayBuffer }
  | { id: number; t: 'create'; files: { path: string; bytes: Uint8Array }[] }
  | { id: number; t: 'scanPackage'; bytes: ArrayBuffer };
export type ZipReply =
  | { id: number; t: 'extracted'; result: ReturnType<typeof extractZip> }
  | { id: number; t: 'created'; bytes: Uint8Array }
  | { id: number; t: 'scanned'; scan: PackageScan }
  | { id: number; t: 'error'; message: string };

export function answerZipRequest(request: ZipRequest): { reply: ZipReply; transfer: ArrayBuffer[] } {
  try {
    if (request.t === 'extract') {
      const result = extractZip(new Uint8Array(request.bytes));
      // Each extracted file has a buffer of its own (concat), so all of them can move.
      return { reply: { id: request.id, t: 'extracted', result }, transfer: result.files.map(f => f.bytes.buffer as ArrayBuffer) };
    }
    if (request.t === 'scanPackage') return { reply: { id: request.id, t: 'scanned', scan: scanPackageBytes(new Uint8Array(request.bytes)) }, transfer: [] };
    const bytes = createZip(request.files);
    return { reply: { id: request.id, t: 'created', bytes }, transfer: [bytes.buffer as ArrayBuffer] };
  } catch (err) {
    return { reply: { id: request.id, t: 'error', message: err instanceof Error ? err.message : String(err) }, transfer: [] };
  }
}
