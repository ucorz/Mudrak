import { describe, expect, it } from 'vitest';
import { LIMITS } from '../core/constants';
import { checkPath } from '../core/paths';
import { conflictCopyName, diffScan, externalChangeAction, keepScanned, type ScanInfo } from './folder-scan';

// What a scan of a live folder found, path → [size, lastModified].
const scan = (entries: Record<string, [number, number]>) =>
  new Map(Object.entries(entries).map(([path, [size, lastModified]]): [string, ScanInfo] => [path, { size, lastModified }]));
const kept = (files: Map<string, ScanInfo>, limits: Parameters<typeof keepScanned>[1] = LIMITS) => [...keepScanned(files, limits).keys()];

describe('diffScan', () => {
  it('finds added and changed files', () => {
    expect(diffScan(scan({ a: [1, 1], b: [1, 1] }), scan({ a: [1, 1], b: [2, 5], c: [1, 1] }))).toEqual({ added: ['c'], removed: [], changed: ['b'] });
  });

  it('puts a missing file in removed', () => {
    expect(diffScan(scan({ a: [1, 1], b: [1, 1] }), scan({ b: [1, 1] }))).toEqual({ added: [], removed: ['a'], changed: [] });
  });

  it('sorts each list and counts a new time or a new size alone as a change', () => {
    const known = scan({ z: [1, 1], m: [1, 1], y: [3, 3], x: [3, 3], w: [3, 3] });
    const scanned = scan({ y: [3, 4], x: [3, 3], w: [4, 3], d: [1, 1], c: [1, 1] });
    expect(diffScan(known, scanned)).toEqual({ added: ['c', 'd'], removed: ['m', 'z'], changed: ['w', 'y'] });
  });
});

describe('externalChangeAction', () => {
  it.each([
    [false, false, 'none'],
    [false, true, 'none'],
    [true, false, 'reload'],
    [true, true, 'conflict'],
  ] as const)('changed on disk %s, local edits %s: %s', (changedOnDisk, localDirty, action) => {
    expect(externalChangeAction({ changedOnDisk, localDirty })).toBe(action);
  });
});

describe('keepScanned', () => {
  it('drops ignored, unsafe and half-written files, as an import would', () => {
    const deep = Array.from({ length: LIMITS.maxPathDepth }, (_, i) => `d${i}`).join('/');
    const files = scan({
      'main.typ': [1, 1], '.git/HEAD': [1, 1], 'node_modules/x/y.typ': [1, 1], 'img/._a.png': [1, 1], '.DS_Store': [1, 1],
      'main.typ.crswap': [1, 1], 'tab\u0009name.typ': [1, 1], [`${'n'.repeat(LIMITS.maxNameChars + 1)}.typ`]: [1, 1], [`${deep}/x.typ`]: [1, 1],
      'chapters/intro.typ': [1, 1],
    });
    expect(kept(files)).toEqual(['chapters/intro.typ', 'main.typ']);
  });

  it('drops a file over the size limit and stops at the file limit, in path order', () => {
    const limits = { ...LIMITS, maxFileBytes: 10, maxFilesPerProject: 3 };
    const files = scan({ 'd.typ': [4, 1], 'a.typ': [4, 1], 'big.pdf': [11, 1], 'c.typ': [10, 1], 'b.typ': [4, 1] });
    expect(kept(files, limits)).toEqual(['a.typ', 'b.typ', 'c.typ']);
  });

  it('skips a file that would pass the project size limit and keeps a smaller one after it', () => {
    const limits = { ...LIMITS, maxProjectBytes: 12 };
    expect(kept(scan({ 'a.typ': [4, 1], 'b.typ': [4, 1], 'c.typ': [5, 1], 'd.typ': [1, 1] }), limits)).toEqual(['a.typ', 'b.typ', 'd.typ']);
  });
});

describe('conflictCopyName', () => {
  const at = new Date(2026, 11, 5, 14, 30);

  it('puts the label and the local time before the extension', () => {
    expect(conflictCopyName('chapters/intro.typ', 'disk', at)).toBe('chapters/intro (disk copy 2026-12-05 1430).typ');
    expect(conflictCopyName('a.b/c.tar.gz', 'Drive', at)).toBe('a.b/c.tar (Drive copy 2026-12-05 1430).gz');
  });

  it('adds it at the end of a name without an extension', () => {
    expect(conflictCopyName('notes', 'disk', at)).toBe('notes (disk copy 2026-12-05 1430)');
    expect(conflictCopyName('x/.gitignore', 'disk', at)).toBe('x/.gitignore (disk copy 2026-12-05 1430)');
  });

  it('pads the month, day, hour and minute', () => {
    expect(conflictCopyName('a.typ', 'disk', new Date(2026, 0, 2, 3, 4))).toBe('a (disk copy 2026-01-02 0304).typ');
  });

  it('shortens a long name so the copy is still a name a file may have', () => {
    const stem = 'n'.repeat(LIMITS.maxNameChars - 4);
    const copy = conflictCopyName(`ch/${stem}.typ`, 'disk', at);
    expect(checkPath(copy)).toBeNull();
    expect(copy).toBe(`ch/${'n'.repeat(LIMITS.maxNameChars - 32)} (disk copy 2026-12-05 1430).typ`);
  });
});
