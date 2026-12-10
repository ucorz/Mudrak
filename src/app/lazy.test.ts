import { describe, expect, it, vi } from 'vitest';
import { lazyOpen } from './lazy';

const settle = () => new Promise(r => setTimeout(r, 0));

describe('lazyOpen', () => {
  it('loads the dialog on the first opening only, and opens it each time', async () => {
    const dialog = { open: vi.fn() };
    const load = vi.fn(async () => dialog);
    const open = lazyOpen(load);
    expect(load).not.toHaveBeenCalled();
    open();
    open();
    await settle();
    open();
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(dialog.open).toHaveBeenCalledTimes(3);
  });

  it('tries the load again after a failure, and reports the failure', async () => {
    const dialog = { open: vi.fn() };
    const failed = vi.fn();
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(dialog);
    const open = lazyOpen(load, failed);
    open();
    await settle();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(dialog.open).not.toHaveBeenCalled();
    open();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });
});
