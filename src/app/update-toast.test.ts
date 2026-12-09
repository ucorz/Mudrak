import { describe, expect, it, vi } from 'vitest';
import { createBusyTracker } from './busy';
import { reloadWhenIdle } from './update-toast';

describe('update toast', () => {
  it('never reloads while busy, and reloads once when the work ends', async () => {
    const busy = createBusyTracker();
    const reload = vi.fn();
    const end = busy.begin('import');
    const done = reloadWhenIdle(busy, reload);
    await new Promise(r => setTimeout(r, 0));
    expect(reload).not.toHaveBeenCalled();
    end();
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads at once when idle', async () => {
    const reload = vi.fn();
    await reloadWhenIdle(createBusyTracker(), reload);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
