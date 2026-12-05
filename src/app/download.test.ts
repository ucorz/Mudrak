import { describe, expect, it } from 'vitest';
import { slugify } from './download';

describe('slugify', () => {
  it('makes a file name from a project name', () => {
    expect(slugify('Academic Paper')).toBe('academic-paper');
    expect(slugify('  Ä/b:c  ')).toBe('a-b-c');
    expect(slugify('')).toBe('document');
  });

  it('keeps letters and digits from any script, and nothing else', () => {
    expect(slugify('Thesis 2026: Draft #3')).toBe('thesis-2026-draft-3');
    expect(slugify('मुद्रक नोट्स')).not.toMatch(/[\s/\\:*?"<>|]/);
    expect(slugify('../../etc')).toBe('etc');
  });
});
