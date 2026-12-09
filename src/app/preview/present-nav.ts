// Present mode's keys (spec §9.4, M4-T07): forward, back, first and last page, clamped to the document.
const FORWARD = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ']);
const BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp']);

export function nextPresentPage(current: number, key: string, total: number): number {
  const last = Math.max(0, total - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  if (FORWARD.has(key)) return Math.min(current + 1, last);
  if (BACK.has(key)) return Math.max(current - 1, 0);
  return current;
}

export const isPresentKey = (key: string): boolean => FORWARD.has(key) || BACK.has(key) || key === 'Home' || key === 'End';
