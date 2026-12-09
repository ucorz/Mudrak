import { type OfflineInputs, offlineLabel, offlineState } from '../core/offline-state';

// The offline indicator in the status bar (spec §8.3). It shows the warm-up progress, "Offline ready"
// when the service worker holds everything, and (from M3-T06) the packages that need the internet.
export interface OfflineStatus {
  setWarm(p: { done: number; total: number } | null): void;
  setMissingPackages(specs: string[]): void;
  app(): Pick<OfflineInputs, 'swActive' | 'warm'>;
}

export function mountOfflineStatus(
  bar: HTMLElement,
  target: Pick<Window, 'addEventListener'>,
): OfflineStatus {
  const el = bar.querySelector<HTMLElement>('[data-testid="status-offline"]') ?? bar;
  const swActive = () => 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null;
  let warm: { done: number; total: number } | null = null;
  let missing: string[] = [];
  const render = () => {
    const label = offlineLabel(offlineState({ swActive: swActive(), warm, missingPackages: missing }));
    el.textContent = label ?? '';
    el.hidden = label === null;
  };
  // Going offline or online changes which packages count as missing and whether the worker still
  // controls the page, so the text is worked out again.
  target.addEventListener('online', render);
  target.addEventListener('offline', render);
  render();
  return {
    setWarm(p) { warm = p; render(); },
    setMissingPackages(specs) { missing = specs; render(); },
    app: () => ({ swActive: swActive(), warm }),
  };
}
