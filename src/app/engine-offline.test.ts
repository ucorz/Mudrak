import { describe, expect, it, vi } from 'vitest';
import { MSG } from '../core/messages';
import type { RestartableEngine } from '../engine/restartable';
import { watchEngineStart } from './engine-offline';

describe('engine offline start', () => {
  it('says the engine is missing, then restarts it and reopens the project when online returns', async () => {
    let fail: (e: Error) => void = () => undefined;
    const engine = {
      ready: new Promise<{ typstVersion: string }>((_, reject) => { fail = reject; }),
      restart: vi.fn(() => { Object.defineProperty(engine, 'ready', { value: Promise.resolve({ typstVersion: 'x' }) }); }),
    } as unknown as RestartableEngine;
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

  it('says the engine failed when online', async () => {
    const shown: string[] = [];
    watchEngineStart({
      engine: { ready: Promise.reject(new Error('x')), restart: vi.fn() } as unknown as RestartableEngine,
      target: { addEventListener: vi.fn() } as unknown as Pick<Window, 'addEventListener'>,
      online: () => true, show: t => shown.push(t), reopen: async () => undefined, restarted: () => undefined,
    });
    await new Promise(r => setTimeout(r, 0));
    expect(shown).toEqual([MSG.engineFailed]);
  });
});
