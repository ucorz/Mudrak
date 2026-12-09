import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMING } from '../core/constants';
import { MSG } from '../core/messages';
import type { CompileResult } from '../engine/client';
import { createBusyTracker } from './busy';
import { type CompileControl, createCompileControl } from './compile-control';

const good = (pages = 1): CompileResult => ({ ok: true, ms: 3, pages: Array.from({ length: pages }, () => ({ width: 595, height: 842 })), diagnostics: [], missingPackages: [] });
const never = () => new Promise<CompileResult>(() => undefined);
type Notice = { text: string; action?: { label: string; run(): void } };

// The page's compiles (spec §6.5, §9.3), with an engine whose compiles the test decides one by one.
function setup(o: { safeMode?: boolean; answers?: (() => Promise<CompileResult>)[]; ready?: Promise<unknown> } = {}) {
  const answers = o.answers ?? [];
  const notices: Notice[] = [];
  const results: CompileResult[] = [];
  const steps: string[] = [];
  const engineCompile = vi.fn(() => (answers.shift() ?? (async () => good()))());
  const engine = {
    ready: (o.ready ?? Promise.resolve({ typstVersion: '0.15.1' })) as Promise<{ typstVersion: string }>,
    restart: vi.fn(async () => { steps.push('restart'); }),
  };
  const watched = { count: 0 };
  const control: CompileControl = createCompileControl({
    engine, safeMode: o.safeMode ?? false, timeoutMs: 1000, restarted: () => { watched.count += 1; },
    busy: { begin: () => () => undefined },
    compile: () => control.guard(engineCompile),
    // As project-engine's reopen: the project goes to the new engine, then a compile is asked for.
    reopen: async () => { steps.push('reopen'); control.schedule(true); },
    stopped: () => { steps.push('hold'); },
    onResult: r => { results.push(r); },
    notify: (text, action) => { notices.push(action ? { text, action } : { text }); },
    online: () => true,
  });
  return { control, engine, engineCompile, notices, results, steps, watched };
}

describe('compile control', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('debounces automatic compiles and shows the result', async () => {
    const { control, results } = setup();
    control.schedule();
    await vi.advanceTimersByTimeAsync(TIMING.compileDebounceMs);
    expect(results).toEqual([good()]);
  });

  // The preview is held first (fix round 1): the restarted engine has no document to render pages from.
  it('a stopped compile holds the preview, restarts the engine, opens the project again and compiles again', async () => {
    const { control, engine, engineCompile, notices, results, steps } = setup({ answers: [never] });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(steps).toEqual(['hold', 'restart', 'reopen']);
    expect(engine.restart).toHaveBeenCalledTimes(1);
    expect(notices).toEqual([{ text: MSG.compileTimeout }]);
    expect(engineCompile).toHaveBeenCalledTimes(2);
    expect(results).toEqual([good()]);
  });

  it('after three stops pauses auto-compile, until Compile is pressed', async () => {
    const { control, engineCompile, notices } = setup({ answers: [never, never, never, never] });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(engineCompile).toHaveBeenCalledTimes(3);
    const paused = notices.at(-1);
    expect(paused?.text).toBe(MSG.autoCompilePaused);
    expect(paused?.action?.label).toBe('Compile');

    control.schedule();
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(engineCompile).toHaveBeenCalledTimes(3);

    paused?.action?.run();
    await vi.advanceTimersByTimeAsync(0);
    expect(engineCompile).toHaveBeenCalledTimes(4);
  });

  it('compileNow resumes a paused auto-compile', async () => {
    const { control, engineCompile, results } = setup({ answers: [never, never, never] });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(5000);
    control.compileNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(engineCompile).toHaveBeenCalledTimes(4);
    expect(results).toEqual([good()]);
    control.schedule();
    await vi.advanceTimersByTimeAsync(TIMING.compileDebounceMs);
    expect(engineCompile).toHaveBeenCalledTimes(5);
  });

  it('in safe mode compiles only on request', async () => {
    const { control, engineCompile } = setup({ safeMode: true });
    control.schedule(true);
    control.schedule();
    await vi.advanceTimersByTimeAsync(5000);
    expect(engineCompile).not.toHaveBeenCalled();
    control.compileNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(engineCompile).toHaveBeenCalledTimes(1);
  });

  it('times a compile from the moment the engine is ready', async () => {
    let ready: (v: unknown) => void = () => undefined;
    const { control, engine, results } = setup({ ready: new Promise(resolve => { ready = resolve; }) });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(engine.restart).not.toHaveBeenCalled();
    ready({ typstVersion: '0.15.1' });
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual([good()]);
  });

  it('an engine failure shows the error text, and the next request compiles', async () => {
    const { control, notices, results } = setup({ answers: [async () => { throw new Error('crashed'); }] });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(notices).toEqual([{ text: MSG.engineFailed }]);
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual([good()]);
  });

  // The restarted engine has no pages: a failed compile then reports none, and the preview would
  // empty. The page keeps the last good ones instead (spec §6.5).
  it('keeps the last good pages for a failed compile after a restart', async () => {
    const failed: CompileResult = { ok: false, ms: 1, pages: [], diagnostics: [], missingPackages: [] };
    const { control, results } = setup({ answers: [async () => good(2), never, async () => failed, async () => failed] });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(0);
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(results.map(r => [r.ok, r.pages.length])).toEqual([[true, 2], [false, 2]]);
  });

  // Review M3 (Minor 4): the page watches each restarted engine's start, as it watches the first, so
  // one that fails offline starts again when the network returns (engine-offline.ts).
  it('tells the page each time it restarts the engine', async () => {
    const { control, watched } = setup({ answers: [never] });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(watched.count).toBe(1);
  });

  // Review M3 (Minor 1, probe B): a restart that never settled (a new worker whose renderer or font
  // manifest download hangs) held the compile slot and `busy` for good, so Compile, Mod+Enter and the
  // update's Reload all waited forever, and MSG.compileTimeout was never shown.
  it('says a stop at once, and a restart that never finishes gives the slot back', async () => {
    const busy = createBusyTracker();
    const notices: string[] = [];
    let ready: Promise<{ typstVersion: string }> = Promise.resolve({ typstVersion: '0.15.1' });
    // As the real client: restart() replaces `ready` with the new worker's, which never comes.
    const engine = {
      get ready() { return ready; },
      restart: vi.fn(() => {
        ready = new Promise(() => undefined);
        return ready.then(() => undefined);
      }),
    };
    const engineCompile = vi.fn(never);
    const control: CompileControl = createCompileControl({
      engine, safeMode: false, timeoutMs: 1000, busy, online: () => true,
      compile: () => control.guard(engineCompile),
      reopen: async () => undefined, stopped: () => undefined, onResult: () => undefined,
      notify: text => { notices.push(text); },
    });
    control.schedule(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(notices).toEqual([MSG.compileTimeout]);
    expect(busy.isBusy()).toBe(true);
    await vi.advanceTimersByTimeAsync(TIMING.engineRestartMs);
    expect(busy.isBusy()).toBe(false);
    // A compile asked for now waits for the restart no longer than the same limit, then says the
    // engine failed (reloading is the way out), and the slot is free again.
    control.compileNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(busy.isBusy()).toBe(true);
    await vi.advanceTimersByTimeAsync(TIMING.engineRestartMs);
    expect(busy.isBusy()).toBe(false);
    expect(engineCompile).toHaveBeenCalledTimes(1);
    expect(notices).toEqual([MSG.compileTimeout, MSG.engineFailed]);
  });
});
