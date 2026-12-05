import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompileResult } from './client';
import { createCompileScheduler } from './scheduler';

const result = (ms: number): CompileResult => ({ ok: true, ms, pages: [], diagnostics: [], missingPackages: [] });

function setup() {
  const runs: { resolve(r: CompileResult): void }[] = [];
  const results: number[] = [];
  const scheduler = createCompileScheduler({
    debounceMs: 300,
    run: () => new Promise<CompileResult>(resolve => { runs.push({ resolve }); }),
    onResult: r => results.push(r.ms),
  });
  return { scheduler, runs, results };
}

describe('compile scheduler', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('three schedule() calls within 300 ms cause one run', () => {
    const { scheduler, runs } = setup();
    scheduler.schedule();
    vi.advanceTimersByTime(100);
    scheduler.schedule();
    vi.advanceTimersByTime(100);
    scheduler.schedule();
    vi.advanceTimersByTime(299);
    expect(runs).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(runs).toHaveLength(1);
  });

  it('a schedule() while a run is in flight causes exactly one more run after it', async () => {
    const { scheduler, runs } = setup();
    scheduler.schedule(true);
    scheduler.schedule();
    vi.advanceTimersByTime(300);
    scheduler.schedule();
    vi.advanceTimersByTime(300);
    expect(runs).toHaveLength(1);
    runs[0].resolve(result(1));
    await vi.runAllTimersAsync();
    expect(runs).toHaveLength(2);
    runs[1].resolve(result(2));
    await vi.runAllTimersAsync();
    expect(runs).toHaveLength(2);
  });

  it('schedule(true) runs at once', () => {
    const { scheduler, runs } = setup();
    scheduler.schedule();
    scheduler.schedule(true);
    expect(runs).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(runs).toHaveLength(1);
  });

  it('onResult gets the results in order', async () => {
    const { scheduler, runs, results } = setup();
    scheduler.schedule(true);
    scheduler.schedule(true);
    runs[0].resolve(result(1));
    await vi.runAllTimersAsync();
    runs[1].resolve(result(2));
    await vi.runAllTimersAsync();
    expect(results).toEqual([1, 2]);
  });

  it('after dispose() nothing runs', async () => {
    const { scheduler, runs, results } = setup();
    scheduler.schedule(true);
    scheduler.schedule();
    vi.advanceTimersByTime(300);
    scheduler.schedule();
    scheduler.dispose();
    runs[0].resolve(result(1));
    await vi.runAllTimersAsync();
    scheduler.schedule(true);
    expect(runs).toHaveLength(1);
    expect(results).toEqual([]);
  });

  it('keeps going after a failed run', async () => {
    const calls: number[] = [];
    const scheduler = createCompileScheduler({
      debounceMs: 300,
      run: () => {
        calls.push(calls.length);
        return calls.length === 1 ? Promise.reject(new Error('engine stopped')) : Promise.resolve(result(5));
      },
      onResult: r => calls.push(r.ms * 100),
    });
    scheduler.schedule(true);
    scheduler.schedule(true);
    await vi.runAllTimersAsync();
    expect(calls).toEqual([0, 1, 500]);
  });

  it('uses the injected timers', () => {
    const timers: (() => void)[] = [];
    let cleared = 0;
    const runs: number[] = [];
    const scheduler = createCompileScheduler({
      debounceMs: 300,
      run: () => { runs.push(1); return new Promise(() => {}); },
      onResult: () => {},
      setTimer: fn => timers.push(fn),
      clearTimer: () => { cleared += 1; },
    });
    scheduler.schedule();
    scheduler.schedule();
    expect(cleared).toBe(1);
    timers[1]();
    expect(runs).toEqual([1]);
  });
});
