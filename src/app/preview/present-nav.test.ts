import { describe, expect, it } from 'vitest';
import { nextPresentPage } from './present-nav';

describe('nextPresentPage', () => {
  it('moves forward with the right and down arrows, PageDown and space, and stops at the end', () => {
    expect(nextPresentPage(0, 'ArrowRight', 3)).toBe(1);
    expect(nextPresentPage(0, 'ArrowDown', 3)).toBe(1);
    expect(nextPresentPage(1, 'PageDown', 3)).toBe(2);
    expect(nextPresentPage(2, ' ', 3)).toBe(2);
  });

  it('moves back with the left and up arrows and PageUp, and stops at the start', () => {
    expect(nextPresentPage(1, 'PageUp', 3)).toBe(0);
    expect(nextPresentPage(2, 'ArrowLeft', 3)).toBe(1);
    expect(nextPresentPage(0, 'ArrowUp', 3)).toBe(0);
  });

  it('jumps with Home and End', () => {
    expect(nextPresentPage(1, 'End', 3)).toBe(2);
    expect(nextPresentPage(2, 'Home', 3)).toBe(0);
  });

  it('stays put on any other key', () => {
    expect(nextPresentPage(1, 'x', 3)).toBe(1);
    expect(nextPresentPage(1, 'Enter', 3)).toBe(1);
  });
});
