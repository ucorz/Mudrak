// Gives the e2e tests handles to the app's internals (index §5) without changing anything else:
// window.__mudrak is set only when the page was opened with ?e2e=1. Later tasks add their own
// handles (the store in M1-T10, openFolderForTest and folderScans in M4-T09), so new ones are merged
// into what is there.
export function exposeTestHook(api: Record<string, unknown>): void {
  if (new URLSearchParams(window.location.search).get('e2e') !== '1') return;
  const w = window as Window & { __mudrak?: Record<string, unknown> };
  w.__mudrak = { ...w.__mudrak, ...api };
}

// A number from the URL, such as ?compileTimeoutMs=2000, read only in e2e mode (index §5), so a
// shared link can't change how the app behaves. Anything but a positive number keeps the fallback.
export function e2eNumber(name: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  const params = new URLSearchParams(window.location.search);
  if (params.get('e2e') !== '1') return fallback;
  const raw = params.get(name)?.trim() ?? '';
  const value = raw === '' ? NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
