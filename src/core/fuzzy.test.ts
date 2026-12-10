import { describe, expect, it } from 'vitest';
import { fuzzyScore, pathScore } from './fuzzy';

describe('fuzzyScore', () => {
  it('scores runs and word starts', () => {
    expect(fuzzyScore('main', 'main.typ')).toBe(22);
    expect(fuzzyScore('main', 'chapters/domain.typ')).toBe(19);
  });

  it('gives null when a character is missing', () => {
    expect(fuzzyScore('xyz', 'main.typ')).toBeNull();
    expect(fuzzyScore('mn', 'nm')).toBeNull();
  });

  it('gives 0 for an empty query', () => {
    expect(fuzzyScore('', 'anything')).toBe(0);
  });

  it('ignores letter case', () => {
    expect(fuzzyScore('PDF', 'Export pdf')).toBe(fuzzyScore('pdf', 'Export PDF'));
    expect(fuzzyScore('pdf', 'Export PDF')).toBe(8);   // greedy: the p of "Export" comes first
  });
});

// M4 review: the greedy scan finds the m of "examples" before the file name's, so a nested exact name
// (14) lost to a fuzzy match (19). Quick open scores the file name too and keeps the better.
describe('pathScore', () => {
  it('ranks a nested exact file name above a fuzzy match', () => {
    expect(fuzzyScore('main', 'examples/main.typ')).toBe(14);
    expect(pathScore('main', 'examples/main.typ')).toBe(22);
    expect(pathScore('main', 'chapters/domain.typ')).toBe(19);
    expect(pathScore('refs', 'chapters/refs.bib')).toBeGreaterThan(pathScore('refs', 'references/old.typ') ?? 0);
  });

  it('still matches across folders, and gives null when neither matches', () => {
    expect(pathScore('chdo', 'chapters/domain.typ')).toBe(fuzzyScore('chdo', 'chapters/domain.typ'));
    expect(pathScore('xyz', 'chapters/domain.typ')).toBeNull();
    expect(pathScore('main', 'main.typ')).toBe(22);
  });
});
