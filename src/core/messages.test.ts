import { describe, expect, it } from 'vitest';
import { MSG } from './messages';
import type { SyncStatus } from './types';

// Built from two parts because src/repo.test.ts rejects the marker word anywhere under src/.
const FORBIDDEN = ['Typst Studio', 'TO' + 'DO'];

const SYNC_STATUSES: SyncStatus[] = [
  'not-connected', 'synced', 'syncing', 'changes-not-synced', 'offline', 'conflict', 'reconnect-needed', 'error',
];

// Templated messages are called with a number for every parameter: numbers format with toFixed,
// and template strings accept them too.
function allStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    const fn = value as (...args: number[]) => unknown;
    return allStrings(fn(...Array<number>(fn.length).fill(7)));
  }
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(allStrings);
  return [];
}

describe('messages', () => {
  it('engineLoading formats both sizes with one decimal', () => {
    expect(MSG.engineLoading(4.1, 10.9)).toBe('Loading Typst engine… 4.1 / 10.9 MB');
  });

  it('packageMissing names the package spec', () => {
    expect(MSG.packageMissing('@preview/cetz:0.4.2')).toBe(
      "@preview/cetz:0.4.2 isn't downloaded yet. Connect to the internet once to fetch it.",
    );
  });

  it('fileUnreadable names the file, and counts the others (M3-R)', () => {
    expect(MSG.fileUnreadable('images/a.png')).toBe("Couldn't read images/a.png from this browser's storage. Replace or delete it.");
    expect(MSG.fileUnreadable('images/a.png', 2)).toBe("Couldn't read images/a.png and 2 more file(s) from this browser's storage. Replace or delete them.");
  });

  it('backupReminder says what to do (M3-T09)', () => {
    expect(MSG.backupReminder).toBe('This project changed this week but has no recent backup. Export it, or sync it to Drive.');
  });

  it('package messages name the package and state the limits (M3-T04)', () => {
    expect(MSG.packageTooLarge('@preview/a:1.0.0')).toBe("@preview/a:1.0.0 is larger than 30 MiB and wasn't downloaded.");
    expect(MSG.packageUnsafe('@preview/a:1.0.0')).toBe('@preview/a:1.0.0 contains unsafe file paths and was rejected.');
    expect(MSG.packageFetchFailed('@preview/a:1.0.0')).toBe("Couldn't download @preview/a:1.0.0. Check the name and version.");
    expect(MSG.packageLimit).toBe('This project uses more packages than Mudrak allows (50 packages or 200 MiB).');
  });

  it('safeMode says why auto-compile and sync are off (M3-T08)', () => {
    expect(MSG.safeMode).toBe('Safe mode: the last two starts failed, so auto-compile and sync are off. Export your work, then leave safe mode.');
  });

  it('movedToTrash names what was moved (M2-T07)', () => {
    expect(MSG.movedToTrash('intro.typ')).toBe('intro.typ moved to Trash.');
  });

  it('every message is non-empty and free of old names and markers', () => {
    const texts = allStrings(MSG);
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      expect(text.length, 'empty message').toBeGreaterThan(0);
      for (const bad of FORBIDDEN) expect(text, `"${text}" contains "${bad}"`).not.toContain(bad);
    }
  });

  it('sync labels cover the eight SyncStatus values', () => {
    expect(Object.keys(MSG.sync)).toEqual(SYNC_STATUSES);
  });
});
