import { describe, expect, it } from 'vitest';
import { bootDecision } from './safe-mode';

// Spec §9.3: the start counter goes up at every boot; the third start after two that never reached
// a preview opens in safe mode.
describe('bootDecision', () => {
  it('counts the first two starts without safe mode', () => {
    expect(bootDecision(0)).toEqual({ safeMode: false, next: 1 });
    expect(bootDecision(1)).toEqual({ safeMode: false, next: 2 });
  });

  it('opens in safe mode after two failed starts', () => {
    expect(bootDecision(2)).toEqual({ safeMode: true, next: 3 });
    expect(bootDecision(3)).toEqual({ safeMode: true, next: 4 });
  });

  it('treats a count it cannot read as 0', () => {
    expect(bootDecision(NaN)).toEqual(bootDecision(0));
    expect(bootDecision(-4)).toEqual(bootDecision(0));
  });
});
