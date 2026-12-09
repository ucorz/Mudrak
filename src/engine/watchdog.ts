import type { CompileResult } from './client';

// The compile watchdog (spec §6.5): a compile still running after `timeoutMs` is stopped by
// restarting the engine, and after `pauseAfterKills` stops in a row auto-compile pauses until the
// user asks for a compile. A run that settles in time, with a result or an error, ends the streak:
// the engine answered.
export interface Watchdog {
  guard(run: () => Promise<CompileResult>): Promise<CompileResult | null>;   // null when the compile was stopped
  readonly paused: boolean;
  resume(): void;
}

const STOPPED = Symbol('stopped');

export function createWatchdog(opts: {
  timeoutMs: number; pauseAfterKills: number; restart(): Promise<void>;
  onKill(kills: number): void; onPause(): void;
  setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void;
}): Watchdog {
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let kills = 0;
  let paused = false;

  return {
    async guard(run) {
      let timer: unknown = null;
      const stopped = new Promise<typeof STOPPED>(resolve => { timer = setTimer(() => resolve(STOPPED), opts.timeoutMs); });
      let outcome: CompileResult | typeof STOPPED;
      try {
        outcome = await Promise.race([run(), stopped]);
      } catch (err) {
        kills = 0;
        throw err;
      } finally {
        clearTimer(timer);
      }
      if (outcome !== STOPPED) {
        kills = 0;
        return outcome;
      }
      // The stopped run's request fails with EngineRestartedError; the race has already moved on.
      // A restart that fails still stopped the compile, and the next request reports the engine.
      await opts.restart().catch(() => undefined);
      kills += 1;
      const pausing = !paused && kills >= opts.pauseAfterKills;
      if (pausing) paused = true;
      opts.onKill(kills);
      if (pausing) opts.onPause();
      return null;
    },
    get paused() { return paused; },
    resume() {
      paused = false;
      kills = 0;
    },
  };
}

// Memoized compile results stay in WASM memory until evicted (spec §6.5: every 20 compiles).
export function shouldEvict(compiles: number, every = 20): boolean {
  return compiles > 0 && compiles % every === 0;
}
