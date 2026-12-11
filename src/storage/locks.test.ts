import { describe, expect, it } from 'vitest';
import { LOCKS } from '../core/constants';
import { fakeLocks } from '../../tests/support/fake-locks';
import { acquireProjectLock, acquireSyncLeader, createChannel, type ChannelMessage, withSyncLock } from './locks';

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

describe('acquireSyncLeader', () => {
  it('the first tab leads; another follows until the leader lets go', async () => {
    const locks = fakeLocks();
    const first = await acquireSyncLeader(locks);
    const second = await acquireSyncLeader(locks);
    expect([first.leader, second.leader]).toEqual([true, false]);
    expect(locks.names()).toEqual(['mudrak:sync']);
    first.release();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(first.leader).toBe(false);
    expect((await acquireSyncLeader(locks)).leader).toBe(true);
  });

  it('a tab that waits takes over when the leader lets go', async () => {
    const locks = fakeLocks();
    const first = await acquireSyncLeader(locks);
    let told = 0;
    const second = await acquireSyncLeader(locks, () => { told += 1; });
    expect([second.leader, told]).toEqual([false, 0]);
    first.release();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([second.leader, told]).toEqual([true, 1]);
    second.release();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(locks.names()).toEqual([]);
  });

  it('a sync-status message carries the project, status and last sync time', () => {
    const sent: ChannelMessage[] = [];
    const fakeChannel = { postMessage: (m: ChannelMessage) => sent.push(m), close: () => undefined, onmessage: null } as unknown as BroadcastChannel;
    createChannel(() => undefined, () => fakeChannel).post({ type: 'sync-status', projectId: 'p1', status: 'synced', lastSyncAt: 5 });
    expect(sent).toEqual([{ type: 'sync-status', projectId: 'p1', status: 'synced', lastSyncAt: 5 }]);
  });
});

describe('withSyncLock', () => {
  it('runs passes from two tabs one after the other, and lets go after each', async () => {
    const locks = fakeLocks();
    const order: string[] = [];
    const run = (name: string) => withSyncLock(async () => {
      order.push(`${name} start`);
      await new Promise(resolve => setTimeout(resolve, 5));
      order.push(`${name} end`);
    }, locks);
    await Promise.all([run('a'), run('b')]);
    expect(order).toEqual(['a start', 'a end', 'b start', 'b end']);
    expect(locks.names()).toEqual([]);
  });
});
