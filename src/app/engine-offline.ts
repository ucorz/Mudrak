import { engineErrorText } from '../core/offline-state';
import type { EngineClient } from '../engine/client';

// A first visit that goes offline before the engine is stored can't start it (spec §8.1). The page
// says so, the editor keeps working, and when the network returns the engine is started again with
// the project's current files. A restart's new worker (the watchdog's) can fail offline the same
// way, so the returned function watches the start of the engine as it is now; the page calls it
// after each restart.
export interface EngineOfflineDeps {
  engine: Pick<EngineClient, 'ready' | 'restart'>;
  target: Pick<Window, 'addEventListener'>;
  online(): boolean;
  show(text: string): void;
  reopen(): Promise<void>;   // sends the open project to the new engine
  restarted(): void;         // the page's views start watching the new engine
}

// The `online` event can come before the network carries requests, so a start right after it can
// fail too (M4-H1). Such a start is tried again after these pauses before the dock says it failed.
const RETRY_AFTER_ONLINE_MS = [1000, 3000, 6000];

export function watchEngineStart(d: EngineOfflineDeps): () => void {
  // Each start is watched once, however often the page asks, so one `online` event restarts once.
  let watched: Promise<unknown> | null = null;
  // How many tries have followed the last `online` event; null when the start wasn't one of them.
  let retried: number | null = null;
  const start = () => {
    d.show('');
    // restart() downloads the engine again, since the first download failed; a new failure
    // reaches `ready`, which the next watch reads.
    d.engine.restart().catch(() => undefined);
    d.restarted();
    void d.reopen().then(watch, watch);
  };
  const watch = () => {
    const ready = d.engine.ready;
    if (ready === watched) return;
    watched = ready;
    ready.then(() => { retried = null; }, () => {
      if (d.online() && retried !== null && retried < RETRY_AFTER_ONLINE_MS.length) {
        setTimeout(start, RETRY_AFTER_ONLINE_MS[retried]);
        retried += 1;
        return;
      }
      retried = null;
      d.show(engineErrorText(d.online()));
      if (d.online()) return;
      d.target.addEventListener('online', () => {
        retried = 0;
        start();
      }, { once: true });
    });
  };
  watch();
  return watch;
}
