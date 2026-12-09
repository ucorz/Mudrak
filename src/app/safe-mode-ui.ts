import { SETTINGS_KEYS, TIMING } from '../core/constants';
import { MSG } from '../core/messages';
import { bootDecision } from '../core/safe-mode';
import { getSetting, setSetting } from './settings';

// Safe mode (spec §9.3). Every start adds one to a counter in localStorage, and the counter goes back
// to 0 TIMING.safeModeResetMs after the app shows its first compile result (or its engine fails to
// start, which isn't a crash). A start that finds two starts that never got there opens without
// auto-compile and auto-sync, with a banner, so the user can export their work.
export interface SafeMode {
  readonly on: boolean;   // no auto-compile, no auto-sync (M5 reads the same flag)
  started(): void;        // the app works: reset the counter TIMING.safeModeResetMs from now (once)
}

export interface BootCounterDeps {
  get(): string | null;
  set(value: string): void;
  onPageHide(fn: () => void): void;
  later(fn: () => void, ms: number): void;
}

export function countBoot(d: BootCounterDeps): SafeMode {
  const { safeMode, next } = bootDecision(Number(d.get() ?? '0'));
  d.set(String(next));
  // A page that is closed or reloaded normally didn't crash, so its start is taken back, unless the
  // counter was written since (reset, "Leave safe mode", another tab). A crashed or killed page gets
  // no pagehide, so its start still counts.
  d.onPageHide(() => {
    if (d.get() === String(next)) d.set(String(next - 1));
  });
  let resetting = false;
  return {
    on: safeMode,
    started() {
      if (resetting) return;
      resetting = true;
      d.later(() => d.set('0'), TIMING.safeModeResetMs);
    },
  };
}

// The banner above the workspace (index §5 `banner-safe-mode`): "Compile" compiles once, as Mod+Enter
// does; "Leave safe mode" starts the count again and reloads.
function showSafeModeBanner(root: HTMLElement, compile: () => void, leave: () => void): void {
  const banner = document.createElement('div');
  banner.className = 'banner banner-with-action';
  banner.dataset.testid = 'banner-safe-mode';
  banner.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = MSG.safeMode;
  const button = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-secondary';
    b.textContent = label;
    b.addEventListener('click', run);
    return b;
  };
  banner.append(text, button('Compile', compile), button('Leave safe mode', leave));
  root.prepend(banner);
}

export function startSafeMode(opts: { root: HTMLElement | null; compile(): void }): SafeMode {
  const key = SETTINGS_KEYS.bootCount;
  const mode = countBoot({
    get: () => getSetting(key),
    set: value => setSetting(key, value),
    onPageHide: fn => window.addEventListener('pagehide', fn),
    later: (fn, ms) => { setTimeout(fn, ms); },
  });
  if (mode.on && opts.root) {
    showSafeModeBanner(opts.root, opts.compile, () => {
      setSetting(key, '0');
      location.reload();
    });
  }
  return mode;
}
