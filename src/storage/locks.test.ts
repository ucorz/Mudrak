import { describe, expect, it } from 'vitest';
import { LOCKS } from '../core/constants';
import { acquireProjectLock, createChannel, type ChannelMessage } from './locks';

// A LockManager that follows the Web Locks rules this app uses: `ifAvailable` gets null when the
// lock is taken, `steal` takes it anyway and the old holder's request rejects with AbortError, and
// a lock is held until its callback's promise settles.
function fakeLocks(): LockManager & { names(): string[] } {
  const held = new Map<string, () => void>();
  const request = ((name: string, options: LockOptions, callback: (lock: Lock | null) => unknown) => {
    if (held.has(name) && !options.steal) {
      if (!options.ifAvailable) throw new Error('waiting for a lock is not modelled');
      return Promise.resolve(callback(null));
    }
    held.get(name)?.();
    return new Promise<unknown>((resolve, reject) => {
      const abort = () => { held.delete(name); reject(new DOMException('The lock was stolen.', 'AbortError')); };
      held.set(name, abort);
      Promise.resolve(callback({ name, mode: 'exclusive' } as Lock)).then(value => {
        if (held.get(name) === abort) held.delete(name);
        resolve(value);
      }, reject);
    });
  }) as LockManager['request'];
  return { request, query: async () => ({ held: [], pending: [] }), names: () => [...held.keys()] };
}

describe('acquireProjectLock', () => {
  it('holds the first lock and not the second', async () => {
    const locks = fakeLocks();
    const first = await acquireProjectLock('p1', { locks });
    const second = await acquireProjectLock('p1', { locks });
    expect(first.held).toBe(true);
    expect(second.held).toBe(false);
    expect(locks.names()).toEqual([`${LOCKS.projectPrefix}p1`]);
  });

  it('locks each project on its own', async () => {
    const locks = fakeLocks();
    expect((await acquireProjectLock('p1', { locks })).held).toBe(true);
    expect((await acquireProjectLock('p2', { locks })).held).toBe(true);
  });

  it('a steal takes the lock, and the first holder hears that it lost it', async () => {
    const locks = fakeLocks();
    const first = await acquireProjectLock('p1', { locks });
    let lost = 0;
    first.onLost(() => { lost++; });
    const thief = await acquireProjectLock('p1', { locks, steal: true });
    await Promise.resolve();
    expect(thief.held).toBe(true);
    expect(first.held).toBe(false);
    expect(lost).toBe(1);
  });

  // Review M2-R: a tab still booting registers onLost after the steal may already have happened.
  it('tells a holder that registers late that the lock is already gone', async () => {
    const locks = fakeLocks();
    const first = await acquireProjectLock('p1', { locks });
    await acquireProjectLock('p1', { locks, steal: true });
    await new Promise(resolve => setTimeout(resolve));
    let lost = 0;
    first.onLost(() => { lost++; });
    expect(lost).toBe(1);
    expect(first.held).toBe(false);
  });

  it('release lets the next tab take the lock, without calling onLost', async () => {
    const locks = fakeLocks();
    const first = await acquireProjectLock('p1', { locks });
    let lost = 0;
    first.onLost(() => { lost++; });
    first.release();
    await new Promise(resolve => setTimeout(resolve));
    expect(first.held).toBe(false);
    expect((await acquireProjectLock('p1', { locks })).held).toBe(true);
    expect(lost).toBe(0);
  });

  it('counts as held where the browser has no Web Locks', async () => {
    expect((await acquireProjectLock('p1', { locks: undefined })).held).toBe(true);
  });
});

describe('createChannel', () => {
  it('posts and receives messages on the mudrak channel, and closes', () => {
    const made: { name: string; channel: { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown): void; close(): void; posted: unknown[]; closed: boolean } }[] = [];
    const factory = (name: string) => {
      const channel = { onmessage: null, posted: [] as unknown[], closed: false, postMessage(m: unknown) { this.posted.push(m); }, close() { this.closed = true; } };
      made.push({ name, channel });
      return channel as unknown as BroadcastChannel;
    };
    const received: ChannelMessage[] = [];
    const channel = createChannel(m => received.push(m), factory);
    channel.post({ type: 'projects-changed' });
    made[0].channel.onmessage?.({ data: { type: 'settings-changed', key: 'mudrak:wrap' } } as MessageEvent);
    channel.close();
    expect(made.map(m => m.name)).toEqual(['mudrak']);
    expect(made[0].channel.posted).toEqual([{ type: 'projects-changed' }]);
    expect(received).toEqual([{ type: 'settings-changed', key: 'mudrak:wrap' }]);
    expect(made[0].channel.closed).toBe(true);
  });
});
