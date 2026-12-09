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

// A zip whose central directory lists only its first entry, though `count` entries sit in the file.
function hiddenEntries(count: number): Uint8Array {
  const whole = zipSync(Object.fromEntries(Array.from({ length: count }, (_, i) => [`f${i}.typ`, text('x')])), { level: 0 });
  const view = new DataView(whole.buffer, whole.byteOffset, whole.byteLength);
  let eocd = whole.byteLength - 22;
  while (view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  const cd = view.getUint32(eocd + 16, true);
  const first = 46 + view.getUint16(cd + 28, true) + view.getUint16(cd + 30, true) + view.getUint16(cd + 32, true);
  const out = new Uint8Array(cd + first + 22);
  out.set(whole.subarray(0, cd + first), 0);
  out.set(whole.subarray(eocd, eocd + 22), cd + first);
  const end = new DataView(out.buffer);
  end.setUint16(cd + first + 8, 1, true);
  end.setUint16(cd + first + 10, 1, true);
  end.setUint32(cd + first + 12, first, true);
  end.setUint32(cd + first + 16, cd, true);
  return out;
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

  // Review M2-R: fflate's streaming reader recursed about twice per entry, so an archive of 2,500 or
  // more entries overflowed the stack, well under the 5,000-entry limit.
  it('extracts an archive at the entry limit', () => {
    const many = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`chapters/f${i}.typ`, text(`= ${i}`)]));
    const { verdict, files } = extractZip(zipSync(many));
    expect(verdict).toEqual({ ok: true });
    expect(files).toHaveLength(5000);
  });

  it('refuses an archive that holds more entries than its directory lists', () => {
    const { verdict, files } = extractZip(hiddenEntries(30), testLimits);
    expect(verdict).toMatchObject({ ok: false, reason: 'too-many-entries' });
    expect(files).toEqual([]);
  });
});
