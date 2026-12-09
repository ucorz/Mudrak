import { TIMING } from '../core/constants';
import { MSG } from '../core/messages';
import { engineErrorText } from '../core/offline-state';
import type { PageSize } from '../core/types';
import type { CompileResult, EngineClient } from '../engine/client';
import { createCompileScheduler } from '../engine/scheduler';
import { createWatchdog } from '../engine/watchdog';
import type { BusyTracker } from './busy';
import { e2eNumber } from './test-hook';

// The page's compiles (spec §6.5, §9.3). Automatic ones (edits, file actions, a re-open) are
// debounced, and skipped while the watchdog has paused auto-compile or the page is in safe mode;
// Mod+Enter and the Compile buttons resume and compile at once. Each engine compile runs under the
// watchdog: a stop says so, keeps the preview, restarts the engine with the module the page already
// compiled, opens the project in it again and asks for the next compile. The restart and re-open are
// timed too (TIMING.engineRestartMs), so a new worker that never starts can't hold the one compile
// slot, and `busy`, for good. Kept out of main.ts.
export interface CompileControl {
  schedule(immediate?: boolean): void;   // an automatic compile
  compileNow(): void;                     // asked for by the user
  guard(run: () => Promise<CompileResult>): Promise<CompileResult | null>;   // one engine compile; null when stopped
}

export interface CompileControlDeps {
  engine: Pick<EngineClient, 'ready' | 'restart'>;
  safeMode: boolean;
  busy: Pick<BusyTracker, 'begin'>;
  compile(): Promise<CompileResult | null>;   // one compile as the user sees it, packages included
  reopen(): Promise<void>;                     // the project, opened in the restarted engine
  stopped(): void;                             // a stop: the preview holds its pages (the new engine has none)
  onResult(result: CompileResult): void;
  notify(text: string, action?: { label: string; run(): void }): void;
  online(): boolean;
  restarted?(): void;                          // the engine was restarted: the page watches its start
  timeoutMs?: number;
}

// A compile the watchdog stopped, and one not started because auto-compile is paused: neither is
// an engine failure, so neither shows the engine's error message.
const STOPPED = new Error('The compile was stopped.');
const SKIPPED = new Error('Auto-compile is paused.');
const RESTART_HUNG = new Error('The engine did not restart in time.');

// The job, or RESTART_HUNG once TIMING.engineRestartMs has passed; the job itself goes on.
function within(job: Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(RESTART_HUNG), TIMING.engineRestartMs);
    job.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export function createCompileControl(d: CompileControlDeps): CompileControl {
  // The restarted engine holds no pages, so a failed compile after a restart reports none; the
  // last good ones stay on screen instead of an empty preview (spec §6.5).
  let lastGood: PageSize[] = [];
  let restarted = false;
  // A restart and re-open still running. Compiles wait for it, within the same limit, so none reaches
  // an engine that doesn't have the project yet.
  let restarting: Promise<void> | null = null;
  const compileNow = () => {
    watchdog.resume();
    scheduler.schedule(true);
  };
  const watchdog = createWatchdog({
    timeoutMs: d.timeoutMs ?? e2eNumber('compileTimeoutMs', TIMING.compileTimeoutMs),
    pauseAfterKills: TIMING.autoCompilePauseAfterKills,
    // Inside the stopped compile's run, so a compile asked for meanwhile waits for the re-open. The
    // stop is said at once, not when the restart ends. The preview is held before the engine goes, so
    // no scroll in between drops a page it can't get back. A restart that takes longer than
    // TIMING.engineRestartMs counts as a failed one: the watchdog ends the run and frees the slot.
    restart() {
      restarted = true;
      d.notify(MSG.compileTimeout);
      d.stopped();
      const job = (async () => {
        const started = d.engine.restart();
        d.restarted?.();
        await started;
        await d.reopen();
      })();
      restarting = job;
      const done = () => { if (restarting === job) restarting = null; };
      job.then(done, done);
      return within(job);
    },
    onKill: () => undefined,
    onPause: () => d.notify(MSG.autoCompilePaused, { label: 'Compile', run: compileNow }),
  });
  const scheduler = createCompileScheduler({
    debounceMs: TIMING.compileDebounceMs,
    run: () => {
      // A compile asked for before auto-compile paused doesn't run.
      if (watchdog.paused) return Promise.reject(SKIPPED);
      const end = d.busy.begin('compile');
      // A restart the stopped run gave up on gets the same time again; if it still hasn't finished,
      // the engine can't compile and the dock says so (reloading is the way out).
      const before = restarting ? within(restarting) : Promise.resolve();
      return before.then(() => d.compile()).then(result => result ?? Promise.reject(STOPPED)).catch((err: unknown) => {
        if (err !== STOPPED) d.notify(engineErrorText(d.online()));
        throw err;
      }).finally(end);
    },
    onResult(result) {
      if (result.ok) {
        lastGood = result.pages;
        restarted = false;
      }
      const keep = !result.ok && restarted && result.pages.length === 0 && lastGood.length > 0;
      d.onResult(keep ? { ...result, pages: lastGood } : result);
    },
  });

  return {
    schedule(immediate) {
      if (d.safeMode || watchdog.paused) return;
      scheduler.schedule(immediate);
    },
    compileNow,
    // The time limit counts from the moment the engine is ready: a first visit's 30 MB download, or a
    // restart's start, is never a runaway compile.
    guard: run => d.engine.ready.then(() => watchdog.guard(run)),
  };
}
