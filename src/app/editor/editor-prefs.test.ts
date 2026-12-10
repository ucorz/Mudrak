import { describe, expect, it } from 'vitest';
import { fontSizeFrom } from './editor-prefs';

describe('fontSizeFrom', () => {
  it('takes a whole size from 12 to 20 px', () => {
    expect(fontSizeFrom(12)).toBe(12);
    expect(fontSizeFrom(17)).toBe(17);
    expect(fontSizeFrom(20)).toBe(20);
  });

  it('falls back to 14 px for anything else', () => {
    for (const value of [11, 21, 15.5, '16', null, undefined, Number.NaN]) expect(fontSizeFrom(value)).toBe(14);
  });
});
