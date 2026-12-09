import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMING } from '../core/constants';
import { MSG } from '../core/messages';
import type { CompileResult } from '../engine/client';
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
  const control: CompileControl = createCompileControl({
    engine, safeMode: o.safeMode ?? false, timeoutMs: 1000,
    busy: { begin: () => () => undefined },
    compile: () => control.guard(engineCompile),
    // As project-engine's reopen: the project goes to the new engine, then a compile is asked for.
    reopen: async () => { steps.push('reopen'); control.schedule(true); },
    stopped: () => { steps.push('hold'); },
    onResult: r => { results.push(r); },
    notify: (text, action) => { notices.push(action ? { text, action } : { text }); },
    online: () => true,
  });
  return { control, engine, engineCompile, notices, results, steps };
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
});
