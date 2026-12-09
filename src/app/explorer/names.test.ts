import { describe, expect, it } from 'vitest';
import { copyName, isValidName } from './names';

// Names for new, renamed and duplicated files and folders (spec §7.1).
describe('copyName', () => {
  it('adds "copy" before the extension, then numbers it', () => {
    expect(copyName('a.typ', new Set(['a.typ']))).toBe('a copy.typ');
    expect(copyName('a.typ', new Set(['a.typ', 'a copy.typ']))).toBe('a copy 2.typ');
    expect(copyName('ch/a.typ', new Set(['ch/a.typ', 'ch/a copy.typ', 'ch/a copy 2.typ']))).toBe('ch/a copy 3.typ');
    expect(copyName('figures', new Set(['figures']))).toBe('figures copy');
    expect(copyName('ch/.hidden', new Set())).toBe('ch/.hidden copy');
  });
});

describe('isValidName', () => {
  it('accepts a plain file or folder name', () => {
    expect(isValidName('intro.typ')).toBe(true);
    expect(isValidName('Figures 2')).toBe(true);
  });

  it('refuses empty names, separators and unsafe names', () => {
    for (const name of ['', 'x/y', 'x\\y', '.', '..', 'a\u0000b', 'n'.repeat(121)]) expect(isValidName(name)).toBe(false);
  });
});
