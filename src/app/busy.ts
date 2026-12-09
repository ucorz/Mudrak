// Counts the work that must not be cut off by a reload (spec §8.2): compiles, imports and sync.
export interface BusyTracker { begin(kind: 'compile' | 'import' | 'sync'): () => void; isBusy(): boolean; whenIdle(): Promise<void> }

export function createBusyTracker(): BusyTracker {
  let active = 0;
  let waiters: (() => void)[] = [];
  return {
    begin() {
      active += 1;
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        active -= 1;
        if (active > 0) return;
        const ready = waiters;
        waiters = [];
        for (const resolve of ready) resolve();
      };
    },
    isBusy: () => active > 0,
    whenIdle: () => (active === 0 ? Promise.resolve() : new Promise<void>(resolve => { waiters.push(resolve); })),
  };
}
