import { describe, expect, it } from 'vitest';
import { createBusyTracker } from './busy';

describe('busy tracker', () => {
  it('whenIdle resolves at once when idle', async () => {
    const busy = createBusyTracker();
    expect(busy.isBusy()).toBe(false);
    await busy.whenIdle();
  });

  it('whenIdle waits for every begun task', async () => {
    const busy = createBusyTracker();
    const endA = busy.begin('compile');
    const endB = busy.begin('import');
    let idle = false;
    void busy.whenIdle().then(() => { idle = true; });
    await Promise.resolve();
    expect(busy.isBusy()).toBe(true);
    endA();
    await Promise.resolve();
    expect(idle).toBe(false);
    endB();
    await Promise.resolve();
    expect(idle).toBe(true);
    expect(busy.isBusy()).toBe(false);
  });

  it('an end function called twice has no extra effect', async () => {
    const busy = createBusyTracker();
    const endA = busy.begin('sync');
    const endB = busy.begin('sync');
    endA();
    endA();
    expect(busy.isBusy()).toBe(true);
    endB();
    expect(busy.isBusy()).toBe(false);
  });
});
