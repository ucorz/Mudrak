import { describe, expect, it } from 'vitest';
import { clampExplorerWidth, clampSplit, DEFAULT_LAYOUT, parseLayout, serializeLayout } from './layout-math';

describe('layout math', () => {
  it('clampExplorerWidth keeps the explorer between 180 and 420 px', () => {
    expect(clampExplorerWidth(100)).toBe(180);
    expect(clampExplorerWidth(500)).toBe(420);
    expect(clampExplorerWidth(300)).toBe(300);
  });

  it('clampSplit keeps the editor share between 0.2 and 0.8', () => {
    expect(clampSplit(0.1)).toBe(0.2);
    expect(clampSplit(0.9)).toBe(0.8);
  });

  it('DEFAULT_LAYOUT is the spec default', () => {
    expect(DEFAULT_LAYOUT).toEqual({ explorerWidth: 248, explorerOpen: true, split: 0.55 });
  });

  it('parseLayout falls back to the default for missing or broken input', () => {
    expect(parseLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout('{bad')).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout('42')).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout('{"explorerWidth":"wide","explorerOpen":"yes","split":null}')).toEqual(DEFAULT_LAYOUT);
  });

  it('parseLayout clamps stored values', () => {
    expect(parseLayout('{"explorerWidth":9999,"explorerOpen":false,"split":0.5}')).toEqual({
      explorerWidth: 420, explorerOpen: false, split: 0.5,
    });
  });

  it('serializeLayout then parseLayout round-trips', () => {
    const state = { explorerWidth: 300, explorerOpen: false, split: 0.42 };
    expect(parseLayout(serializeLayout(state))).toEqual(state);
  });
});
