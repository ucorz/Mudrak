import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompileResult } from './client';
import { createWatchdog, shouldEvict } from './watchdog';

const ok: CompileResult = { ok: true, ms: 5, pages: [], diagnostics: [], missingPackages: [] };
const never = () => new Promise<CompileResult>(() => undefined);

function setup() {
  const restart = vi.fn(async () => undefined);
  const onKill = vi.fn();
  const onPause = vi.fn();
  const watchdog = createWatchdog({ timeoutMs: 20_000, pauseAfterKills: 3, restart, onKill, onPause });
  return { watchdog, restart, onKill, onPause };
}

// Stops a run that never settles: the timer fires, then the restart finishes.
async function stop(watchdog: ReturnType<typeof setup>['watchdog']) {
  const guarded = watchdog.guard(never);
  await vi.advanceTimersByTimeAsync(20_000);
  return guarded;
}

describe('watchdog', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('stops a run that never settles at 20,000 ms', async () => {
    const { watchdog, restart, onKill } = setup();
    const guarded = watchdog.guard(never);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(restart).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(restart).toHaveBeenCalledTimes(1);
    expect(onKill).toHaveBeenCalledWith(1);
    expect(await guarded).toBeNull();
    expect(watchdog.paused).toBe(false);
  });

  it('returns the result of a run that settles in time', async () => {
    const { watchdog, restart } = setup();
    await expect(watchdog.guard(async () => ok)).resolves.toBe(ok);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(restart).not.toHaveBeenCalled();
  });

  it('pauses after three stops in a row and calls onPause once', async () => {
    const { watchdog, onKill, onPause } = setup();
    expect(await stop(watchdog)).toBeNull();
    expect(await stop(watchdog)).toBeNull();
    expect(watchdog.paused).toBe(false);
    expect(await stop(watchdog)).toBeNull();
    expect(watchdog.paused).toBe(true);
    expect(onKill.mock.calls).toEqual([[1], [2], [3]]);
    expect(onPause).toHaveBeenCalledTimes(1);
    await stop(watchdog);
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('a successful run in between resets the count', async () => {
    const { watchdog, onKill } = setup();
    await stop(watchdog);
    await stop(watchdog);
    await watchdog.guard(async () => ok);
    await stop(watchdog);
    expect(onKill.mock.calls).toEqual([[1], [2], [1]]);
    expect(watchdog.paused).toBe(false);
  });

  it('a run that fails in time passes its error on and ends the streak', async () => {
    const { watchdog, onKill } = setup();
    await stop(watchdog);
    await expect(watchdog.guard(async () => { throw new Error('engine'); })).rejects.toThrow('engine');
    await stop(watchdog);
    expect(onKill.mock.calls).toEqual([[1], [1]]);
  });

  it('resume() clears paused and the count', async () => {
    const { watchdog, onKill } = setup();
    for (let i = 0; i < 3; i++) await stop(watchdog);
    expect(watchdog.paused).toBe(true);
    watchdog.resume();
    expect(watchdog.paused).toBe(false);
    await stop(watchdog);
    expect(onKill).toHaveBeenLastCalledWith(1);
    expect(watchdog.paused).toBe(false);
  });

  it('a restart that fails still counts the stop', async () => {
    const onKill = vi.fn();
    const watchdog = createWatchdog({
      timeoutMs: 100, pauseAfterKills: 3, onKill, onPause: () => undefined,
      restart: async () => { throw new Error('no engine'); },
    });
    const guarded = watchdog.guard(never);
    await vi.advanceTimersByTimeAsync(100);
    expect(await guarded).toBeNull();
    expect(onKill).toHaveBeenCalledWith(1);
  });

  it('uses the timers it is given', async () => {
    const timers: { fn: () => void; ms: number }[] = [];
    const cleared: unknown[] = [];
    const watchdog = createWatchdog({
      timeoutMs: 7, pauseAfterKills: 3, restart: async () => undefined, onKill: () => undefined, onPause: () => undefined,
      setTimer: (fn, ms) => timers.push({ fn, ms }), clearTimer: h => cleared.push(h),
    });
    await watchdog.guard(async () => ok);
    expect(timers.map(t => t.ms)).toEqual([7]);
    expect(cleared).toEqual([1]);
  });
});

describe('shouldEvict', () => {
  it('is true every 20 compiles', () => {
    expect(shouldEvict(20)).toBe(true);
    expect(shouldEvict(40)).toBe(true);
    expect(shouldEvict(0)).toBe(false);
    expect(shouldEvict(19)).toBe(false);
    expect(shouldEvict(21)).toBe(false);
  });

  it('takes another interval', () => {
    expect(shouldEvict(5, 5)).toBe(true);
    expect(shouldEvict(6, 5)).toBe(false);
  });
});
