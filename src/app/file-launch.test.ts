import { describe, expect, it, vi } from 'vitest';
import { type LaunchParams, routeLaunchedFile, setupFileLaunch } from './file-launch';

describe('routeLaunchedFile', () => {
  it('routes Typst files and zips, in any letter case, and ignores the rest', () => {
    expect(routeLaunchedFile('paper.typ')).toBe('typ');
    expect(routeLaunchedFile('Project.ZIP')).toBe('zip');
    expect(routeLaunchedFile('notes.txt')).toBe('ignore');
    expect(routeLaunchedFile('typ')).toBe('ignore');
  });
});

describe('setupFileLaunch', () => {
  it('passes the launched files to onFiles', async () => {
    const queue: { consumer?: (params: LaunchParams) => void | Promise<void> } = {};
    const onFiles = vi.fn();
    setupFileLaunch({ launchQueue: { setConsumer: fn => { queue.consumer = fn; } }, onFiles });
    const paper = new File(['= Paper'], 'paper.typ', { type: 'text/plain' });
    const zip = new File([new Uint8Array([80, 75])], 'project.zip', { type: 'application/zip' });
    await queue.consumer?.({ files: [{ getFile: async () => paper }, { getFile: async () => zip }] });
    expect(onFiles).toHaveBeenCalledWith([paper, zip]);
  });

  it('skips a handle it cannot read, and calls nothing for an empty launch', async () => {
    const queue: { consumer?: (params: LaunchParams) => void | Promise<void> } = {};
    const onFiles = vi.fn();
    setupFileLaunch({ launchQueue: { setConsumer: fn => { queue.consumer = fn; } }, onFiles });
    await queue.consumer?.({ files: [] });
    expect(onFiles).not.toHaveBeenCalled();
    const paper = new File(['= Paper'], 'paper.typ');
    await queue.consumer?.({ files: [{ getFile: () => Promise.reject(new Error('gone')) }, { getFile: async () => paper }] });
    expect(onFiles).toHaveBeenCalledWith([paper]);
  });

  // Chromium has sent a window's last launch again when the window reloads, and a launched file opens
  // by reloading into its new project (M4 review).
  it('ignores a launch this window has handled already, as when Chromium sends it again after a reload', async () => {
    const kept = new Map<string, string>();
    const handled = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    const paper = new File(['= Paper'], 'paper.typ', { lastModified: 1 });
    const onFiles = vi.fn();
    const page = () => {
      const queue: { consumer?: (params: LaunchParams) => void | Promise<void> } = {};
      setupFileLaunch({ launchQueue: { setConsumer: fn => { queue.consumer = fn; } }, onFiles, handled });
      return queue;
    };
    await page().consumer?.({ files: [{ getFile: async () => paper }] });
    expect(onFiles).toHaveBeenCalledTimes(1);
    await page().consumer?.({ files: [{ getFile: async () => paper }] });
    expect(onFiles).toHaveBeenCalledTimes(1);
    const edited = new File(['= Paper, edited'], 'paper.typ', { lastModified: 2 });
    await page().consumer?.({ files: [{ getFile: async () => edited }] });
    expect(onFiles).toHaveBeenCalledTimes(2);
  });

  it('still passes the files on when the window storage refuses', async () => {
    const queue: { consumer?: (params: LaunchParams) => void | Promise<void> } = {};
    const onFiles = vi.fn();
    const refuse = () => { throw new DOMException('blocked', 'SecurityError'); };
    setupFileLaunch({ launchQueue: { setConsumer: fn => { queue.consumer = fn; } }, onFiles, handled: { getItem: refuse, setItem: refuse } });
    const paper = new File(['= Paper'], 'paper.typ');
    await queue.consumer?.({ files: [{ getFile: async () => paper }] });
    expect(onFiles).toHaveBeenCalledWith([paper]);
  });

  it('does nothing without a launchQueue', () => {
    const onFiles = vi.fn();
    expect(() => setupFileLaunch({ onFiles })).not.toThrow();
    expect(onFiles).not.toHaveBeenCalled();
  });
});
