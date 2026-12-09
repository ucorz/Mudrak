// Service-worker registration, ported from gati-chitra (spec §8.1, §8.2). It registers in production
// builds only; e2e runs (?e2e=1) leave it off unless they ask for it with ?sw=1.

export interface SwDeps {
  container: Pick<ServiceWorkerContainer, 'register' | 'addEventListener' | 'controller'> | undefined;
  prod: boolean;
  enabled: boolean;
  base: string;
  reload(): void;
  showUpdate(onReload: () => void): void;
  showOfflineReady(): void;
}

interface WorkerWithEvents {
  state: string;
  addEventListener(type: string, listener: () => void): void;
  postMessage(message: unknown): void;
}

interface RegistrationLike {
  active?: object | null;
  waiting?: { state?: string; postMessage(message: unknown): void } | null;
  installing?: WorkerWithEvents | null;
  addEventListener?(type: string, listener: () => void): void;
}

export function swEnabled(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.get('e2e') !== '1' || params.get('sw') === '1';
}

export async function registerServiceWorker(deps: SwDeps): Promise<void> {
  if (!deps.prod || !deps.enabled || !deps.container) return;
  const { container, reload, showUpdate, showOfflineReady } = deps;
  const base = deps.base.endsWith('/') ? deps.base : `${deps.base}/`;

  // The page reloads only after the user chose Reload on an update. A first install also changes the
  // controller (the worker claims the page), and that must not reload a page that is just starting.
  let requested = false;
  let reloading = false;
  container.addEventListener('controllerchange', () => {
    if (!requested || reloading) return;
    reloading = true;
    reload();
  });

  // A browser may refuse (a private window, blocked storage); the app then runs without offline use.
  const registration = (await container.register(`${base}sw.js`, { scope: base }).catch(() => undefined)) as RegistrationLike | undefined;
  if (!registration) return;

  // A new version never takes over by itself (spec §8.2): the Reload button sends skipWaiting.
  // If another tab already chose Reload, the new version is active and only this page is old.
  const promptUpdate = (worker: { state?: string; postMessage(message: unknown): void }) => {
    showUpdate(() => {
      if (worker.state === 'activated') {
        reload();
        return;
      }
      requested = true;
      worker.postMessage({ type: 'skipWaiting' });
    });
  };
  // A new worker is an update only if an older one was active when it appeared. Whether the page is
  // controlled says nothing: a first install claims the page, and Firefox and WebKit can make it the
  // controller before its "installed" event reaches the page (M3-CI).
  if (registration.waiting) {
    if (registration.active) promptUpdate(registration.waiting);
    else showOfflineReady();
  }

  const track = (worker: WorkerWithEvents) => {
    const update = Boolean(registration.active);
    worker.addEventListener('statechange', () => {
      if (worker.state !== 'installed') return;
      if (update) promptUpdate(worker);
      else showOfflineReady();
    });
  };
  if (registration.installing) track(registration.installing);
  registration.addEventListener?.('updatefound', () => {
    if (registration.installing) track(registration.installing);
  });
}
