import { LIMITS } from '../core/constants';

// Judges a zip by the sizes its central directory declares, before anything is inflated (spec §12.2
// item 4, §14). Declared sizes can lie; extractZip also counts what really comes out.

export interface ZipEntryInfo { name: string; originalSize: number; compressedSize: number }
export type ZipVerdict = { ok: true } | { ok: false; reason: 'too-many-entries' | 'too-large' | 'ratio'; detail: string };
// The card's `Pick<typeof LIMITS, …>` would keep LIMITS' literal types (`as const`) and accept no
// other value, so the keys are the same and the values are plain numbers.
export type ZipLimits = { [K in keyof Pick<typeof LIMITS, 'zipMaxEntries' | 'zipMaxTotalBytes' | 'zipMaxRatio' | 'zipRatioMinBytes' | 'maxFileBytes'>]: number };

const MiB = 1024 * 1024;
const mb = (bytes: number) => `${(bytes / MiB).toFixed(1)} MB`;

export function checkZipEntries(entries: ZipEntryInfo[], limits: ZipLimits = LIMITS): ZipVerdict {
  if (entries.length > limits.zipMaxEntries) {
    return { ok: false, reason: 'too-many-entries', detail: `${entries.length} entries; at most ${limits.zipMaxEntries}` };
  }
  let total = 0;
  for (const entry of entries) {
    if (entry.originalSize > limits.maxFileBytes) {
      return { ok: false, reason: 'too-large', detail: `${entry.name} is ${mb(entry.originalSize)}; at most ${mb(limits.maxFileBytes)} per file` };
    }
    // A highly compressed large entry is how a zip bomb looks; small files may compress as they like.
    const ratio = entry.originalSize / Math.max(entry.compressedSize, 1);
    if (entry.originalSize > limits.zipRatioMinBytes && ratio > limits.zipMaxRatio) {
      return { ok: false, reason: 'ratio', detail: `${entry.name} expands ${Math.round(ratio)} times; at most ${limits.zipMaxRatio}` };
    }
    total += entry.originalSize;
  }
  if (total > limits.zipMaxTotalBytes) {
    return { ok: false, reason: 'too-large', detail: `${mb(total)} in all; at most ${mb(limits.zipMaxTotalBytes)}` };
  }
  return { ok: true };
}
