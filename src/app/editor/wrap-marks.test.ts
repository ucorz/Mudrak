import { describe, expect, it } from 'vitest';
import { toggleMarks } from './wrap-marks';

describe('toggleMarks', () => {
  it('wraps the selection in the mark and keeps the word selected', () => {
    expect(toggleMarks('hello world', 6, 11, '*')).toEqual({ from: 6, to: 11, insert: '*world*', selFrom: 7, selTo: 12 });
  });

  it('removes the marks around a selection that sits between them', () => {
    expect(toggleMarks('hello *world*', 7, 12, '*')).toEqual({ from: 6, to: 13, insert: 'world', selFrom: 6, selTo: 11 });
  });

  it('inserts a pair with the cursor between them for an empty selection', () => {
    expect(toggleMarks('ab', 1, 1, '_')).toEqual({ from: 1, to: 1, insert: '__', selFrom: 2, selTo: 2 });
  });

  // Pressing the shortcut twice undoes the first press, with or without a selection.
  it('removes the marks of a selection that includes them, and an empty pair', () => {
    expect(toggleMarks('hello *world*', 6, 13, '*')).toEqual({ from: 6, to: 13, insert: 'world', selFrom: 6, selTo: 11 });
    expect(toggleMarks('a__b', 2, 2, '_')).toEqual({ from: 1, to: 3, insert: '', selFrom: 1, selTo: 1 });
  });

  it('leaves the other mark alone', () => {
    expect(toggleMarks('*word*', 1, 5, '_')).toEqual({ from: 1, to: 5, insert: '_word_', selFrom: 2, selTo: 6 });
  });
});
