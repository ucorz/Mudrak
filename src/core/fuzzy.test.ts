import { describe, expect, it } from 'vitest';
import { fuzzyScore } from './fuzzy';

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
