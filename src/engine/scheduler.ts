import type { CompileResult } from './client';

// Compile scheduling (spec §6.5): edits are debounced, Mod+Enter compiles at once, and at most one
// compile runs with at most one waiting. The waiting one runs after the current one, so it always
// sees the latest text.

export interface CompileScheduler { schedule(immediate?: boolean): void; dispose(): void }

export function createCompileScheduler(opts: {
  debounceMs: number; run: () => Promise<CompileResult>; onResult: (r: CompileResult) => void;
  setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void;
}): CompileScheduler {
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let timer: unknown = null;
  let running = false;
  let waiting = false;
  let disposed = false;

  const start = () => {
    running = true;
    // A failed run delivers no result; the caller's `run` reports its own failure (main.ts shows
    // MSG.engineFailed), and the next edit compiles again.
    opts.run().then(result => {
      if (!disposed) opts.onResult(result);
    }, () => undefined).finally(() => {
      running = false;
      if (waiting && !disposed) {
        waiting = false;
        start();
      }
    });
  };
  const trigger = () => {
    timer = null;
    if (disposed) return;
    if (running) waiting = true;
    else start();
  };

  return {
    schedule(immediate = false) {
      if (disposed) return;
      if (timer !== null) clearTimer(timer);
      timer = null;
      if (immediate) trigger();
      else timer = setTimer(trigger, opts.debounceMs);
    },
    dispose() {
      disposed = true;
      waiting = false;
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
  };
}
