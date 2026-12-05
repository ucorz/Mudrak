import { describe, expect, it } from 'vitest';
import { fitPageZoom, fitWidthZoom, nextZoom } from './zoom';

describe('zoom', () => {
  it('fits the page width to the container', () => {
    expect(fitWidthZoom(800, 595.28)).toBeCloseTo(800 / (595.28 * 96 / 72), 4);
  });

  it('fits the whole page by its tighter side', () => {
    expect(fitPageZoom(800, 600, 595.28, 841.89)).toBeCloseTo(600 / (841.89 * 96 / 72), 4);
    expect(fitPageZoom(300, 2000, 595.28, 841.89)).toBeCloseTo(300 / (595.28 * 96 / 72), 4);
  });

  it('keeps fitted zoom within 25 % and 400 %', () => {
    expect(fitWidthZoom(5000, 100)).toBe(4);
    expect(fitPageZoom(10, 10, 595.28, 841.89)).toBe(0.25);
  });

  it('steps through PREVIEW.zoomSteps', () => {
    expect(nextZoom(1, 1)).toBe(1.1);
    expect(nextZoom(4, 1)).toBe(4);
    expect(nextZoom(0.25, -1)).toBe(0.25);
    expect(nextZoom(1.05, 1)).toBe(1.1);
    expect(nextZoom(1.05, -1)).toBe(1);
    expect(nextZoom(1, -1)).toBe(0.9);
  });

  it('clamps zoom levels outside the steps', () => {
    expect(nextZoom(9, 1)).toBe(4);
    expect(nextZoom(9, -1)).toBe(4);
    expect(nextZoom(0.1, -1)).toBe(0.25);
    expect(nextZoom(0.1, 1)).toBe(0.25);
  });
});
