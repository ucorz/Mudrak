import { describe, expect, it } from 'vitest';
import { registerServiceWorker, swEnabled, type SwDeps } from './sw-register';

function fakeContainer(registration: object, controller: object | null) {
  const listeners: Record<string, (() => void)[]> = {};
  const registered: { url: string; scope?: string }[] = [];
  return {
    registered,
    fire: (type: string) => listeners[type]?.forEach(fn => fn()),
    container: {
      controller,
      addEventListener: (type: string, fn: () => void) => { (listeners[type] ??= []).push(fn); },
      register: async (url: string, opts?: { scope?: string }) => { registered.push({ url, scope: opts?.scope }); return registration; },
    } as unknown as SwDeps['container'],
  };
}

function deps(container: SwDeps['container'], over: Partial<SwDeps> = {}) {
  const calls = { reload: 0, updates: [] as (() => void)[], offline: 0 };
  const d: SwDeps = {
    container, prod: true, enabled: true, base: '/Mudrak/',
    reload: () => { calls.reload += 1; },
    showUpdate: run => { calls.updates.push(run); },
    showOfflineReady: () => { calls.offline += 1; },
    ...over,
  };
  return { d, calls };
}

describe('service worker registration', () => {
  it('registers sw.js under the base path, in production only', async () => {
    const fake = fakeContainer({}, null);
    await registerServiceWorker(deps(fake.container, { prod: false }).d);
    await registerServiceWorker(deps(fake.container, { enabled: false }).d);
    expect(fake.registered).toEqual([]);
    await registerServiceWorker(deps(fake.container).d);
    expect(fake.registered).toEqual([{ url: '/Mudrak/sw.js', scope: '/Mudrak/' }]);
  });

  it('does not reload when a first install takes control of the page', async () => {
    const fake = fakeContainer({}, null);
    const { d, calls } = deps(fake.container);
    await registerServiceWorker(d);
    fake.fire('controllerchange');
    expect(calls.reload).toBe(0);
  });

  it('offers an update, and reloads once after Reload', async () => {
    const posted: unknown[] = [];
    const fake = fakeContainer({ active: { state: 'activated' }, waiting: { postMessage: (m: unknown) => posted.push(m) } }, {});
    const { d, calls } = deps(fake.container);
    await registerServiceWorker(d);
    expect(calls.updates).toHaveLength(1);
    calls.updates[0]();
    expect(posted).toEqual([{ type: 'skipWaiting' }]);
    fake.fire('controllerchange');
    fake.fire('controllerchange');
    expect(calls.reload).toBe(1);
  });

  it('reloads at once when the new version is already active (another tab chose Reload first)', async () => {
    const posted: unknown[] = [];
    const fake = fakeContainer({ active: { state: 'activated' }, waiting: { state: 'activated', postMessage: (m: unknown) => posted.push(m) } }, {});
    const { d, calls } = deps(fake.container);
    await registerServiceWorker(d);
    calls.updates[0]();
    expect(calls.reload).toBe(1);
    expect(posted).toEqual([]);
  });

  // A worker whose state the test moves on; each move fires its statechange listeners.
  function fakeWorker() {
    const listeners: (() => void)[] = [];
    const worker = {
      state: 'installing',
      postMessage: () => undefined,
      addEventListener: (_type: string, fn: () => void) => { listeners.push(fn); },
      become: (state: string) => { worker.state = state; listeners.forEach(fn => fn()); },
    };
    return worker;
  }

  // Seen in Firefox under load (M3-CI): a first install claimed the page, so it was the controller,
  // before its "installed" event reached the page; the page then offered it as an update.
  it('a first install that takes control before its "installed" event is not an update', async () => {
    const worker = fakeWorker();
    const fake = fakeContainer({ installing: worker, waiting: null, active: null, addEventListener: () => undefined }, null);
    const { d, calls } = deps(fake.container);
    await registerServiceWorker(d);
    (fake.container as unknown as { controller: object | null }).controller = worker;
    fake.fire('controllerchange');
    worker.become('installed');
    expect(calls.updates).toHaveLength(0);
    expect(calls.offline).toBe(1);
  });

  it('a first install already waiting when registration resolves is not an update', async () => {
    const fake = fakeContainer({ installing: null, waiting: { state: 'installed', postMessage: () => undefined }, active: null }, null);
    const { d, calls } = deps(fake.container);
    await registerServiceWorker(d);
    expect(calls.updates).toHaveLength(0);
  });

  it('a new version found while an older one is active is offered as an update', async () => {
    const found: (() => void)[] = [];
    const registration = {
      installing: null as ReturnType<typeof fakeWorker> | null, waiting: null, active: { state: 'activated' },
      addEventListener: (_type: string, fn: () => void) => { found.push(fn); },
    };
    const fake = fakeContainer(registration, { state: 'activated' });
    const { d, calls } = deps(fake.container);
    await registerServiceWorker(d);
    const worker = fakeWorker();
    registration.installing = worker;
    found.forEach(fn => fn());
    worker.become('installed');
    expect(calls.updates).toHaveLength(1);
    expect(calls.offline).toBe(0);
  });

  it('a registration the browser refuses is not an unhandled error', async () => {
    const fake = fakeContainer({}, null);
    const container = { ...fake.container, register: async () => { throw new Error('SecurityError'); } } as unknown as SwDeps['container'];
    await expect(registerServiceWorker(deps(container).d)).resolves.toBeUndefined();
  });

  it('is off for e2e runs unless they ask for it', () => {
    expect(swEnabled('')).toBe(true);
    expect(swEnabled('?e2e=1')).toBe(false);
    expect(swEnabled('?e2e=1&sw=1')).toBe(true);
  });
});
