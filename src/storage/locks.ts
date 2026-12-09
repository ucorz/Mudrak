import { CHANNEL, LOCKS } from '../core/constants';
import type { ProjectId } from '../core/types';

// Multi-tab safety (spec §8.5). One tab edits a project at a time: it holds the Web Lock
// `mudrak:project:<id>` until it releases it or another tab steals it ("Edit here instead"), which
// rejects the holder's request with AbortError and calls onLost. A BroadcastChannel tells the other
// tabs when projects or settings change.

export interface ProjectLock { readonly held: boolean; release(): void; onLost(cb: () => void): void }
export type ChannelMessage = { type: 'projects-changed' } | { type: 'settings-changed'; key: string };

// `locks` given as undefined stands for a browser without Web Locks: the tab then edits, as before.
export async function acquireProjectLock(projectId: ProjectId, opts: { steal?: boolean; locks?: LockManager } = {}): Promise<ProjectLock> {
  const locks = 'locks' in opts ? opts.locks : globalThis.navigator?.locks;
  if (!locks) return { held: true, release: () => undefined, onLost: () => undefined };

  let held = false;
  let gone = false;   // stolen; a callback registered later still hears of it
  let release: () => void = () => undefined;
  const lost: (() => void)[] = [];
  const kept = new Promise<void>(resolve => { release = resolve; });
  const granted = await new Promise<boolean>(resolve => {
    const options: LockOptions = opts.steal ? { steal: true } : { ifAvailable: true };
    locks.request(LOCKS.projectPrefix + projectId, options, lock => {
      if (!lock) return resolve(false);
      held = true;
      resolve(true);
      return kept;
    }).catch((err: unknown) => {
      const wasHeld = held;
      held = false;
      if (!wasHeld) return resolve(false);
      if (!(err instanceof DOMException && err.name === 'AbortError')) return;
      gone = true;
      for (const cb of lost) cb();
    });
  });
  return {
    get held() { return held && granted; },
    release() {
      held = false;
      release();
    },
    onLost(cb) {
      if (gone) cb();
      else lost.push(cb);
    },
  };
}

export function createChannel(
  onMessage: (m: ChannelMessage) => void,
  factory: (name: string) => BroadcastChannel = name => new BroadcastChannel(name),
): { post(m: ChannelMessage): void; close(): void } {
  let channel: BroadcastChannel;
  try {
    channel = factory(CHANNEL);
  } catch {
    // No BroadcastChannel in this browser: other tabs catch up when their menus open.
    return { post: () => undefined, close: () => undefined };
  }
  channel.onmessage = (e: MessageEvent<ChannelMessage>) => onMessage(e.data);
  return { post: m => channel.postMessage(m), close: () => channel.close() };
}
