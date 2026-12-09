import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createZip, extractZip } from './zip-core';

// fflate's synchronous API, as zip.worker.ts runs it (spec D8). Node runs the same code.
const KiB = 1024;
const MiB = 1024 * KiB;
const text = (s: string) => new TextEncoder().encode(s);
const testLimits = { zipMaxTotalBytes: MiB, zipMaxRatio: 10, zipRatioMinBytes: 1024, zipMaxEntries: 10, maxFileBytes: MiB };

// A zip bomb that lies: its central directory claims each entry is tiny, so only counting the bytes
// that come out while inflating can stop it.
function lyingZip(size: number): Uint8Array {
  const zip = zipSync({ 'big.txt': new Uint8Array(size).fill(0x61) });
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let i = 0; i + 4 <= zip.byteLength; i++) {
    if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 100, true);   // central directory: uncompressed size
  }
  return zip;
}

describe('createZip and extractZip', () => {
  it('round-trips three files', () => {
    const files = [
      { path: 'main.typ', bytes: text('= Hello') },
      { path: 'chapters/intro.typ', bytes: text('Intro') },
      { path: 'images/fig.png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]) },
    ];
    const { verdict, files: out } = extractZip(createZip(files));
    expect(verdict).toEqual({ ok: true });
    expect(out.map(f => [f.path, [...f.bytes]]).sort()).toEqual(files.map(f => [f.path, [...f.bytes]]).sort());
  });

  it('skips directories', () => {
    const zip = zipSync({ 'docs/': new Uint8Array(0), 'docs/a.typ': text('a'), 'empty/': new Uint8Array(0) });
    expect(extractZip(zip).files.map(f => f.path)).toEqual(['docs/a.typ']);
  });

  it('rejects a bomb before inflating it, and returns no file bytes', () => {
    const zip = createZip([{ path: 'zeros.bin', bytes: new Uint8Array(2 * MiB) }]);
    const result = extractZip(zip, testLimits);
    expect(result.verdict.ok).toBe(false);
    expect(result.files).toEqual([]);
  });

  it('stops a bomb whose declared sizes lie, while inflating it', () => {
    const result = extractZip(lyingZip(2 * MiB), { ...testLimits, zipRatioMinBytes: 4 * MiB });
    expect(result.verdict).toMatchObject({ ok: false, reason: 'too-large', detail: 'big.txt is larger than it says' });
    expect(result.files).toEqual([]);
  });
});
