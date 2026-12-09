import { describe, expect, it } from 'vitest';
import { requestWarmOffline } from './offline-warm';

type Listener = (event: { data: unknown }) => void;

function fakeContainer(withController: boolean) {
  const posted: unknown[] = [];
  const listeners = new Set<Listener>();
  const container = {
    controller: withController ? { postMessage: (message: unknown) => posted.push(message) } : null,
    addEventListener: (type: string, listener: Listener) => { if (type === 'message') listeners.add(listener); },
    removeEventListener: (type: string, listener: Listener) => { if (type === 'message') listeners.delete(listener); },
  };
  const send = (data: unknown) => { for (const listener of listeners) listener({ data }); };
  return { container: container as unknown as Parameters<typeof requestWarmOffline>[0], posted, send };
}

describe('requestWarmOffline', () => {
  it('does nothing without a controller', () => {
    const fake = fakeContainer(false);
    const progress: unknown[] = [];
    const stop = requestWarmOffline(fake.container, p => progress.push(p));
    fake.send({ type: 'warmProgress', done: 1, total: 2 });
    expect(fake.posted).toEqual([]);
    expect(progress).toEqual([]);
    expect(() => stop()).not.toThrow();
    expect(() => requestWarmOffline(undefined, () => undefined)()).not.toThrow();
  });

  it('asks the worker to warm up and reports its progress until unsubscribed', () => {
    const fake = fakeContainer(true);
    const progress: unknown[] = [];
    const stop = requestWarmOffline(fake.container, p => progress.push(p));
    expect(fake.posted).toEqual([{ type: 'warmOffline' }]);
    fake.send({ type: 'warmProgress', done: 0, total: 20 });
    fake.send({ type: 'other' });
    fake.send({ type: 'warmProgress', done: 3, total: 20 });
    stop();
    fake.send({ type: 'warmProgress', done: 4, total: 20 });
    expect(progress).toEqual([{ done: 0, total: 20 }, { done: 3, total: 20 }]);
  });
});
