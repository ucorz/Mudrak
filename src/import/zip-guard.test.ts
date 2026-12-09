import { describe, expect, it } from 'vitest';
import { LIMITS } from '../core/constants';
import { checkZipEntries, type ZipEntryInfo } from './zip-guard';

// Spec §12.2 item 4 and §14: a zip is judged by its declared sizes before anything is inflated.
const KiB = 1024;
const MiB = 1024 * KiB;
const entry = (name: string, originalSize: number, compressedSize = originalSize): ZipEntryInfo => ({ name, originalSize, compressedSize });

describe('checkZipEntries', () => {
  it('accepts an ordinary archive', () => {
    expect(checkZipEntries([entry('main.typ', 2 * KiB, KiB), entry('fig.png', 300 * KiB)])).toEqual({ ok: true });
  });

  it('fails 5,001 entries with too-many-entries', () => {
    const entries = Array.from({ length: LIMITS.zipMaxEntries + 1 }, (_, i) => entry(`f${i}.txt`, 10));
    expect(checkZipEntries(entries)).toMatchObject({ ok: false, reason: 'too-many-entries' });
    expect(checkZipEntries(entries.slice(1))).toEqual({ ok: true });
  });

  it('fails a total over 500 MiB with too-large', () => {
    const entries = Array.from({ length: 11 }, (_, i) => entry(`part${i}.bin`, 48 * MiB, 40 * MiB));
    expect(checkZipEntries(entries)).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('fails a 2 MiB entry with a 1 KiB compressed size with ratio', () => {
    expect(checkZipEntries([entry('bomb.txt', 2 * MiB, KiB)])).toMatchObject({ ok: false, reason: 'ratio' });
  });

  it('accepts a 100 KiB entry at ratio 300 (under zipRatioMinBytes)', () => {
    expect(checkZipEntries([entry('zeros.txt', 100 * KiB, (100 * KiB) / 300)])).toEqual({ ok: true });
  });

  it('fails a single entry over maxFileBytes with too-large', () => {
    expect(checkZipEntries([entry('video.mp4', LIMITS.maxFileBytes + 1, LIMITS.maxFileBytes)])).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('uses the limits it is given', () => {
    const limits = { zipMaxTotalBytes: MiB, zipMaxRatio: 10, zipRatioMinBytes: KiB, zipMaxEntries: 2, maxFileBytes: MiB };
    expect(checkZipEntries([entry('a', 1), entry('b', 1), entry('c', 1)], limits)).toMatchObject({ reason: 'too-many-entries' });
    expect(checkZipEntries([entry('a', 2 * KiB, 100)], limits)).toMatchObject({ reason: 'ratio' });
  });
});
