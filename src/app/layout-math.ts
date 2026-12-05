import { LAYOUT } from '../core/constants';

export interface LayoutState { explorerWidth: number; explorerOpen: boolean; split: number }

export const DEFAULT_LAYOUT: LayoutState = {
  explorerWidth: LAYOUT.explorerDefault,
  explorerOpen: true,
  split: LAYOUT.splitDefault,
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function clampExplorerWidth(px: number): number {
  return clamp(px, LAYOUT.explorerMin, LAYOUT.explorerMax);
}

export function clampSplit(f: number): number {
  return clamp(f, LAYOUT.splitMin, LAYOUT.splitMax);
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// Stored layouts come from localStorage, which the user or an older version may have changed,
// so every field is checked on its own and a bad one falls back to its default.
export function parseLayout(raw: string | null): LayoutState {
  if (raw === null) return { ...DEFAULT_LAYOUT };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
  if (data === null || typeof data !== 'object') return { ...DEFAULT_LAYOUT };
  const d = data as Record<string, unknown>;
  return {
    explorerWidth: isNumber(d.explorerWidth) ? clampExplorerWidth(d.explorerWidth) : DEFAULT_LAYOUT.explorerWidth,
    explorerOpen: typeof d.explorerOpen === 'boolean' ? d.explorerOpen : DEFAULT_LAYOUT.explorerOpen,
    split: isNumber(d.split) ? clampSplit(d.split) : DEFAULT_LAYOUT.split,
  };
}

export function serializeLayout(s: LayoutState): string {
  return JSON.stringify({ explorerWidth: s.explorerWidth, explorerOpen: s.explorerOpen, split: s.split });
}
