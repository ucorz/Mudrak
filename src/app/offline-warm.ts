import type { SwMessage, SwReply } from '../sw/sw-logic';

// Asks the service worker to fetch the engine and font files its caches don't hold yet (spec §8.1,
// "warm offline"), and passes its progress on. The worker fetches them one at a time after the page
// has its engine, so the page's own download never waits behind it.
export function requestWarmOffline(
  container: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener' | 'removeEventListener'> | undefined,
  onProgress: (p: { done: number; total: number }) => void,
): () => void {
  const controller = container?.controller;
  if (!container || !controller) return () => undefined;
  const listener = (event: Event) => {
    const data = (event as MessageEvent<SwReply | null>).data;
    if (data?.type === 'warmProgress') onProgress({ done: data.done, total: data.total });
  };
  container.addEventListener('message', listener);
  controller.postMessage({ type: 'warmOffline' } satisfies SwMessage);
  return () => container.removeEventListener('message', listener);
}

// The page's warm-up request: made once, after the first successful compile. On a first visit the
// new worker may take control of the page a moment later, so the request waits for it.
export function warmUpOnce(
  container: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener' | 'removeEventListener'> | undefined,
  onProgress: (p: { done: number; total: number }) => void,
): () => void {
  let asked = false;
  return () => {
    if (asked || !container) return;
    asked = true;
    const ask = () => void requestWarmOffline(container, onProgress);
    if (container.controller) ask();
    else container.addEventListener('controllerchange', ask, { once: true });
  };
}
