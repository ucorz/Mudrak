import { engineErrorText } from '../core/offline-state';
import type { EngineClient } from '../engine/client';

// A first visit that goes offline before the engine is stored can't start it (spec §8.1). The page
// says so, the editor keeps working, and when the network returns the engine is started again with
// the project's current files.
export interface EngineOfflineDeps {
  engine: Pick<EngineClient, 'ready' | 'restart'>;
  target: Pick<Window, 'addEventListener'>;
  online(): boolean;
  show(text: string): void;
  reopen(): Promise<void>;   // sends the open project to the new engine
  restarted(): void;         // the page's views start watching the new engine
}

export function watchEngineStart(d: EngineOfflineDeps): void {
  const watch = () => {
    d.engine.ready.then(() => undefined, () => {
      d.show(engineErrorText(d.online()));
      if (d.online()) return;
      d.target.addEventListener('online', () => {
        d.show('');
        // restart() downloads the engine again, since the first download failed; a new failure
        // reaches `ready`, which the next watch reads.
        d.engine.restart().catch(() => undefined);
        d.restarted();
        void d.reopen().then(watch, watch);
      }, { once: true });
    });
  };
  watch();
}
