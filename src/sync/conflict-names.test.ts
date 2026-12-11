import { describe, expect, it } from 'vitest';
import { driveCopyName } from './conflict-names';

const at = new Date(2026, 11, 5, 14, 30);

describe('driveCopyName', () => {
  it('puts the Drive copy and its local time before the extension', () => {
    expect(driveCopyName('chapters/intro.typ', at)).toBe('chapters/intro (Drive copy 2026-12-05 1430).typ');
  });

  it('adds it at the end of a name without an extension', () => {
    expect(driveCopyName('notes', at)).toBe('notes (Drive copy 2026-12-05 1430)');
  });

  it('keeps only the last extension, and a dot in a folder name is not one', () => {
    expect(driveCopyName('a.b/c.tar.gz', at)).toBe('a.b/c.tar (Drive copy 2026-12-05 1430).gz');
    expect(driveCopyName('a.b/c', at)).toBe('a.b/c (Drive copy 2026-12-05 1430)');
  });

  it('pads the date and time', () => {
    expect(driveCopyName('x.typ', new Date(2027, 0, 2, 3, 4))).toBe('x (Drive copy 2027-01-02 0304).typ');
  });

  it('keeps the extension as it was written', () => {
    expect(driveCopyName('Photo.PNG', at)).toBe('Photo (Drive copy 2026-12-05 1430).PNG');
  });
});
