import { describe, expect, it } from 'vitest';
import { MSG } from './messages';
import { engineErrorText, offlineLabel, offlineState } from './offline-state';

const base = { swActive: true, warm: { done: 18, total: 18 }, missingPackages: [] as string[] };

describe('offlineState', () => {
  it('needs-packages whatever the other inputs are', () => {
    const missing = ['@preview/a:1.0.0'];
    expect(offlineState({ swActive: false, warm: null, missingPackages: missing })).toEqual({ kind: 'needs-packages', n: 1 });
    expect(offlineState({ ...base, missingPackages: missing })).toEqual({ kind: 'needs-packages', n: 1 });
  });
  it('is hidden without a service worker or without warm-up progress', () => {
    expect(offlineState({ ...base, swActive: false })).toEqual({ kind: 'hidden' });
    expect(offlineState({ ...base, warm: null })).toEqual({ kind: 'hidden' });
  });
  it('is preparing with the percentage rounded down', () => {
    expect(offlineState({ ...base, warm: { done: 3, total: 18 } })).toEqual({ kind: 'preparing', pct: 16 });
  });
  it('is ready when everything is stored', () => {
    expect(offlineState(base)).toEqual({ kind: 'ready' });
  });
});

describe('offlineLabel', () => {
  it('uses the message texts and nothing for hidden', () => {
    expect(offlineLabel({ kind: 'ready' })).toBe(MSG.offlineReady);
    expect(offlineLabel({ kind: 'preparing', pct: 16 })).toBe(MSG.offlinePreparing(16));
    expect(offlineLabel({ kind: 'needs-packages', n: 1 })).toBe(MSG.offlineNeedsPackages(1));
    expect(offlineLabel({ kind: 'hidden' })).toBeNull();
  });
});

describe('engineErrorText', () => {
  it('says the engine is not downloaded when offline, and failed when online', () => {
    expect(engineErrorText(false)).toBe(MSG.engineOffline);
    expect(engineErrorText(true)).toBe(MSG.engineFailed);
  });
});
