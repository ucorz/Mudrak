import { describe, expect, it, vi } from 'vitest';
import { MSG } from '../core/messages';
import type { EngineClient } from '../engine/client';
import { watchEngineStart } from './engine-offline';

describe('engine offline start', () => {
  it('says the engine is missing, then restarts it and reopens the project when online returns', async () => {
    let fail: (e: Error) => void = () => undefined;
    const engine = {
      ready: new Promise<{ typstVersion: string }>((_, reject) => { fail = reject; }),
      restart: vi.fn(async () => { Object.defineProperty(engine, 'ready', { value: Promise.resolve({ typstVersion: 'x' }) }); }),
    } as unknown as Pick<EngineClient, 'ready' | 'restart'>;
    const online = { fn: () => undefined as void };
    const events: string[] = [];
    const shown: string[] = [];
    let isOnline = false;
    watchEngineStart({
      engine,
      target: { addEventListener: (_type: string, fn: () => void) => { online.fn = fn; } } as Pick<Window, 'addEventListener'>,
      online: () => isOnline,
      show: t => shown.push(t),
      reopen: async () => { events.push('reopen'); },
      restarted: () => events.push('restarted'),
    });
    fail(new Error('network'));
    await new Promise(r => setTimeout(r, 0));
    expect(shown).toEqual([MSG.engineOffline]);
    isOnline = true;
    online.fn();
    await new Promise(r => setTimeout(r, 0));
    expect(engine.restart).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['restarted', 'reopen']);
    expect(shown).toEqual([MSG.engineOffline, '']);
  });

  // Review M3 (Minor 4): only the first start was watched, so a watchdog restart whose new worker
  // couldn't start offline left the engine stopped, and the dock's "Connect to the internet" did
  // nothing until a reload. The page now watches each restart's start the same way.
  it('watches a restart too: one that fails offline starts again when the network returns', async () => {
    let ready: Promise<{ typstVersion: string }> = Promise.resolve({ typstVersion: 'x' });
    const engine = {
      get ready() { return ready; },
      restart: vi.fn(async () => { ready = Promise.resolve({ typstVersion: 'x' }); }),
    };
    const listeners: (() => void)[] = [];
    const shown: string[] = [];
    const events: string[] = [];
    let isOnline = false;
    const watch = watchEngineStart({
      engine,
      target: { addEventListener: (_type: string, fn: () => void) => { listeners.push(fn); } } as Pick<Window, 'addEventListener'>,
      online: () => isOnline,
      show: t => shown.push(t),
      reopen: async () => { events.push('reopen'); },
      restarted: () => events.push('restarted'),
    });
    await new Promise(r => setTimeout(r, 0));
    expect(shown).toEqual([]);
    // The watchdog restarts the engine offline, and the new worker can't start.
    let fail: (e: Error) => void = () => undefined;
    ready = new Promise((_, reject) => { fail = reject; });
    watch();
    watch();
    fail(new Error('Failed to fetch'));
    await new Promise(r => setTimeout(r, 0));
    expect(shown).toEqual([MSG.engineOffline]);
    expect(listeners).toHaveLength(1);
    isOnline = true;
    listeners[0]();
    await new Promise(r => setTimeout(r, 0));
    expect(engine.restart).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['restarted', 'reopen']);
    expect(shown).toEqual([MSG.engineOffline, '']);
  });

  // M4-H1: the `online` event can come before the network carries requests (an e2e run saw the
  // compiler download fail at the same instant), so a start right after it can fail too.
  const flaky = (failures: number) => {
    let attempts = 0;
    let ready: Promise<{ typstVersion: string }> = Promise.reject(new Error('offline'));
    ready.catch(() => undefined);
    const engine = {
      get ready() { return ready; },
      restart: vi.fn(async () => {
        attempts += 1;
        ready = attempts <= failures ? Promise.reject(new Error('Failed to fetch')) : Promise.resolve({ typstVersion: 'x' });
        ready.catch(() => undefined);
      }),
    };
    const listeners: (() => void)[] = [];
    const shown: string[] = [];
    let isOnline = false;
    watchEngineStart({
      engine, online: () => isOnline, show: t => shown.push(t), reopen: async () => undefined, restarted: () => undefined,
      target: { addEventListener: (_type: string, fn: () => void) => { listeners.push(fn); } } as Pick<Window, 'addEventListener'>,
    });
    return { engine, shown, comeOnline: () => { isOnline = true; listeners[0]?.(); } };
  };

  it('tries the start again when it fails right after the network returns', async () => {
    vi.useFakeTimers();
    try {
      const { engine, shown, comeOnline } = flaky(2);
      await vi.advanceTimersByTimeAsync(0);
      expect(shown).toEqual([MSG.engineOffline]);
      comeOnline();
      await vi.advanceTimersByTimeAsync(0);
      expect(engine.restart).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(engine.restart).toHaveBeenCalledTimes(3);
      expect(shown).not.toContain(MSG.engineFailed);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the engine failed once the tries after the network returns run out', async () => {
    vi.useFakeTimers();
    try {
      const { engine, shown, comeOnline } = flaky(Infinity);
      await vi.advanceTimersByTimeAsync(0);
      comeOnline();
      await vi.advanceTimersByTimeAsync(0);
      expect(shown).not.toContain(MSG.engineFailed);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(engine.restart).toHaveBeenCalledTimes(4);
      expect(shown.at(-1)).toBe(MSG.engineFailed);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the engine failed when online', async () => {
    const shown: string[] = [];
    watchEngineStart({
      engine: { ready: Promise.reject(new Error('x')), restart: vi.fn(async () => undefined) } as unknown as Pick<EngineClient, 'ready' | 'restart'>,
      target: { addEventListener: vi.fn() } as unknown as Pick<Window, 'addEventListener'>,
      online: () => true, show: t => shown.push(t), reopen: async () => undefined, restarted: () => undefined,
    });
    await new Promise(r => setTimeout(r, 0));
    expect(shown).toEqual([MSG.engineFailed]);
  });
});
