import { MSG } from './messages';

// What the status bar says about offline use (spec §8.3).
export interface OfflineInputs { swActive: boolean; warm: { done: number; total: number } | null; missingPackages: string[] }
export type OfflineState = { kind: 'hidden' } | { kind: 'ready' } | { kind: 'preparing'; pct: number } | { kind: 'needs-packages'; n: number };

export function offlineState(i: OfflineInputs): OfflineState {
  if (i.missingPackages.length > 0) return { kind: 'needs-packages', n: i.missingPackages.length };
  if (!i.swActive || !i.warm) return { kind: 'hidden' };
  if (i.warm.total <= 0 || i.warm.done >= i.warm.total) return { kind: 'ready' };
  return { kind: 'preparing', pct: Math.floor((i.warm.done / i.warm.total) * 100) };
}

export function offlineLabel(s: OfflineState): string | null {
  switch (s.kind) {
    case 'hidden': return null;
    case 'ready': return MSG.offlineReady;
    case 'preparing': return MSG.offlinePreparing(s.pct);
    case 'needs-packages': return MSG.offlineNeedsPackages(s.n);
  }
}

// A failed engine start offline means the engine was never stored; online it is a real failure.
export const engineErrorText = (online: boolean): string => (online ? MSG.engineFailed : MSG.engineOffline);
