import { describe, expect, it } from 'vitest';
import { countWords } from './words';

describe('countWords', () => {
  it('counts runs of letters and digits', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('Hello, wörld 42')).toBe(3);
    expect(countWords('= Title\n#lorem(2)')).toBe(3);
  });

  it('counts letters from any script', () => {
    expect(countWords('मुद्रक है')).toBeGreaterThanOrEqual(2);
    expect(countWords('日本語 text')).toBe(2);
  });
});
