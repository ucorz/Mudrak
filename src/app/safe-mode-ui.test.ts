import { describe, expect, it } from 'vitest';
import { TIMING } from '../core/constants';
import { countBoot } from './safe-mode-ui';

// The start counter behind safe mode (spec §9.3), with the stored value, the page-hide listener and
// the timer under the test's control.
function setup(stored: string | null) {
  const box = { value: stored };
  const hidden: (() => void)[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const mode = countBoot({
    get: () => box.value,
    set: v => { box.value = v; },
    onPageHide: fn => { hidden.push(fn); },
    later: (fn, ms) => { timers.push({ fn, ms }); },
  });
  return { mode, box, hide: () => hidden.forEach(fn => fn()), timers };
}

describe('countBoot', () => {
  it('counts a start, and opens in safe mode after two that never got going', () => {
    const first = setup(null);
    expect(first.mode.on).toBe(false);
    expect(first.box.value).toBe('1');
    const third = setup('2');
    expect(third.mode.on).toBe(true);
    expect(third.box.value).toBe('3');
    expect(setup('rubbish').box.value).toBe('1');
  });

  it('resets the counter TIMING.safeModeResetMs after the app started, once', () => {
    const { mode, box, timers } = setup('1');
    mode.started();
    mode.started();
    expect(timers.map(t => t.ms)).toEqual([TIMING.safeModeResetMs]);
    expect(box.value).toBe('2');
    timers[0]?.fn();
    expect(box.value).toBe('0');
  });

  // A reload or a closed tab isn't a crash, so quick reloads never add up to safe mode.
  it('takes its own start back when the page is hidden normally', () => {
    const { box, hide } = setup('1');
    hide();
    expect(box.value).toBe('1');
  });

  it('leaves a value written since then alone', () => {
    const { box, hide } = setup('0');
    box.value = '2';
    hide();
    expect(box.value).toBe('2');
  });
});
