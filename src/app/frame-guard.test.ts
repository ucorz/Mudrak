import { describe, expect, it } from 'vitest';
import { isFramed } from './frame-guard';

describe('isFramed', () => {
  it('is false for a top-level page and true inside a frame', () => {
    expect(isFramed({ top: 1, self: 1 })).toBe(false);
    expect(isFramed({ top: 1, self: 2 })).toBe(true);
  });

  it('treats a top window it may not read as framed', () => {
    const win = { self: 1, get top(): unknown { throw new Error('SecurityError'); } };
    expect(isFramed(win)).toBe(true);
  });
});
