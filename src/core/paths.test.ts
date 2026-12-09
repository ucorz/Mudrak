import { describe, expect, it } from 'vitest';
import {
  basename, checkPath, dirname, extname, findCaseDuplicates, isIgnoredPath, joinPath, normalizePath, numberedPath, stripCommonRoot, type PathProblem,
} from './paths';

// Spec §7.2 steps 2–4: imported paths are normalised, then rejected or skipped before any byte is read.
describe('normalizePath and checkPath', () => {
  const name121 = 'n'.repeat(121);
  const rows: [string, string, PathProblem | null][] = [
    ['.\\chapters\\a.typ', 'chapters/a.typ', null],
    ['/etc/passwd', '/etc/passwd', 'absolute'],
    ['C:\\x.typ', 'C:/x.typ', 'absolute'],
    ['a/../b.typ', 'a/../b.typ', 'dot-segment'],
    ['a/./b.typ', 'a/./b.typ', 'dot-segment'],
    ['a//b.typ', 'a//b.typ', 'empty-segment'],
    ['a/', 'a/', 'empty-segment'],
    ['a\u0000b', 'a\u0000b', 'control-char'],
    ['a'.repeat(241), 'a'.repeat(241), 'too-long'],
    [Array(33).fill('a').join('/'), Array(33).fill('a').join('/'), 'too-deep'],
    [name121, name121, 'name-too-long'],
    ['e\u0301.typ', '\u00e9.typ', null],
  ];

  it.each(rows)('%j normalises to %j, and checkPath gives %j', (input, normalised, problem) => {
    expect(normalizePath(input)).toBe(normalised);
    expect(checkPath(normalizePath(input))).toBe(problem);
  });

  it('strips every leading ./ and never resolves ..', () => {
    expect(normalizePath('././a.typ')).toBe('a.typ');
    expect(normalizePath('../a.typ')).toBe('../a.typ');
    expect(checkPath('../a.typ')).toBe('dot-segment');
  });

  it('accepts the limits exactly', () => {
    expect(checkPath('a'.repeat(120))).toBeNull();
    expect(checkPath(Array(32).fill('a').join('/'))).toBeNull();
    expect(checkPath(Array(2).fill('b'.repeat(119)).join('/'))).toBeNull();
    expect(checkPath('')).toBe('empty-segment');
  });
});

describe('isIgnoredPath', () => {
  it('skips version-control, dependency and system files', () => {
    for (const path of ['.git/config', 'x/node_modules/y.js', '._a.typ', 'a/.DS_Store']) expect(isIgnoredPath(path)).toBe(true);
  });

  it('keeps ordinary files and dot-folders that are not on the list', () => {
    for (const path of ['main.typ', '.github/x.yml']) expect(isIgnoredPath(path)).toBe(false);
  });
});

describe('stripCommonRoot', () => {
  it('removes a top-level folder shared by every path', () => {
    expect(stripCommonRoot(['p/main.typ', 'p/a/b.typ'])).toEqual({ root: 'p', paths: ['main.typ', 'a/b.typ'] });
  });

  it('leaves paths alone when there is no single top-level folder', () => {
    expect(stripCommonRoot(['main.typ', 'p/x'])).toEqual({ root: null, paths: ['main.typ', 'p/x'] });
    expect(stripCommonRoot(['p/a', 'q/b'])).toEqual({ root: null, paths: ['p/a', 'q/b'] });
    expect(stripCommonRoot([])).toEqual({ root: null, paths: [] });
  });
});

describe('findCaseDuplicates', () => {
  it('groups paths that differ only by letter case', () => {
    expect(findCaseDuplicates(['A.typ', 'a.typ', 'b.typ'])).toEqual([['A.typ', 'a.typ']]);
    expect(findCaseDuplicates(['x/Fig.png', 'X/fig.png', 'x/fig.PNG', 'y.typ'])).toEqual([['x/Fig.png', 'X/fig.png', 'x/fig.PNG']]);
    expect(findCaseDuplicates(['a.typ', 'b.typ'])).toEqual([]);
  });
});

describe('path parts', () => {
  it('splits and joins POSIX paths', () => {
    expect(extname('X.PNG')).toBe('png');
    expect(extname('dir.v2/README')).toBe('');
    expect(extname('.gitignore')).toBe('');
    expect(extname('a.tar.gz')).toBe('gz');
    expect(dirname('a.typ')).toBe('');
    expect(dirname('a/b/c.typ')).toBe('a/b');
    expect(basename('a/b/c.typ')).toBe('c.typ');
    expect(basename('c.typ')).toBe('c.typ');
    expect(joinPath('', 'a.typ')).toBe('a.typ');
    expect(joinPath('ch', 'a.typ')).toBe('ch/a.typ');
  });
});

// One rule for "Keep both" on import and for restoring a trashed file onto a taken path (spec §7.1, §7.2).
describe('numberedPath', () => {
  it('numbers the name before its extension', () => {
    expect(numberedPath('a.typ', 2)).toBe('a (2).typ');
    expect(numberedPath('ch/fig.v2.png', 3)).toBe('ch/fig.v2 (3).png');
    expect(numberedPath('ch/README', 2)).toBe('ch/README (2)');
    expect(numberedPath('dir.v2/x', 2)).toBe('dir.v2/x (2)');
    expect(numberedPath('.gitignore', 2)).toBe('.gitignore (2)');
  });
});
