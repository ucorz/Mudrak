import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  setupInstallPrompt,
  type BeforeInstallPromptEvent,
  type InstallButtonTarget,
  type WindowPromptTarget,
} from './install-prompt';
import * as messageMod from './message';

class MockEmitter {
  listeners: Record<string, Array<(e: Event) => void>> = {};

  addEventListener(type: string, fn: (e: Event) => void): void {
    (this.listeners[type] ??= []).push(fn);
  }

  removeEventListener(type: string, fn: (e: Event) => void): void {
    const list = this.listeners[type];
    const idx = list ? list.indexOf(fn) : -1;
    if (list && idx !== -1) list.splice(idx, 1);
  }

  emit(type: string, event: Event): void {
    for (const fn of this.listeners[type] ?? []) fn(event);
  }
}

describe('install-prompt', () => {
  let btn: InstallButtonTarget & { click(): Promise<void> };
  let win: WindowPromptTarget & MockEmitter;
  let showMessageSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    const emitter = new MockEmitter();
    btn = {
      hidden: false,
      addEventListener: (type: string, fn: (e: Event) => void) => emitter.addEventListener(type, fn),
      removeEventListener: (type: string, fn: (e: Event) => void) => emitter.removeEventListener(type, fn),
      async click() {
        for (const fn of emitter.listeners['click'] ?? []) await fn({ type: 'click' } as Event);
      },
    };
    win = Object.assign(new MockEmitter(), {
      matchMedia: (query: string) => ({ matches: query.includes('standalone') }),
      navigator: { userAgent: 'Chrome/120.0.0.0' },
    });
    showMessageSpy = vi.spyOn(messageMod, 'showMessage').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides the button when running standalone', () => {
    setupInstallPrompt(btn, win);
    expect(btn.hidden).toBe(true);
  });

  it('shows the button on beforeinstallprompt, prompts on click and hides it when accepted', async () => {
    win.matchMedia = () => ({ matches: false });
    btn.hidden = true;
    setupInstallPrompt(btn, win);
    const prompt = vi.fn().mockResolvedValue(undefined);
    const preventDefault = vi.fn();
    win.emit('beforeinstallprompt', {
      preventDefault, prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    } as unknown as BeforeInstallPromptEvent);
    expect(preventDefault).toHaveBeenCalled();
    expect(btn.hidden).toBe(false);
    await btn.click();
    expect(prompt).toHaveBeenCalled();
    expect(btn.hidden).toBe(true);
  });

  it('a click without a saved prompt shows a message starting "To install Mudrak"', async () => {
    win.matchMedia = () => ({ matches: false });
    setupInstallPrompt(btn, win);
    await btn.click();
    expect(showMessageSpy).toHaveBeenCalledWith(expect.stringMatching(/^To install Mudrak.*address bar or menu/));
  });

  it('gives Safari instructions on iOS', async () => {
    win.matchMedia = () => ({ matches: false });
    win.navigator = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)' };
    setupInstallPrompt(btn, win);
    await btn.click();
    expect(showMessageSpy).toHaveBeenCalledWith(expect.stringMatching(/^To install Mudrak.*Share button in Safari/));
  });

  it('hides the button on appinstalled and unsubscribes on cleanup', () => {
    win.matchMedia = () => ({ matches: false });
    const cleanup = setupInstallPrompt(btn, win);
    win.emit('appinstalled', { type: 'appinstalled' } as Event);
    expect(btn.hidden).toBe(true);
    cleanup();
    expect(win.listeners['beforeinstallprompt']).toEqual([]);
    expect(win.listeners['appinstalled']).toEqual([]);
  });
});
