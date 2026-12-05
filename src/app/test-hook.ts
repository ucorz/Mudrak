// Gives the e2e tests handles to the app's internals (index §5) without changing anything else:
// window.__mudrak is set only when the page was opened with ?e2e=1. Later tasks add their own
// handles (the store in M1-T10), so new ones are merged into what is there.
export function exposeTestHook(api: Record<string, unknown>): void {
  if (new URLSearchParams(window.location.search).get('e2e') !== '1') return;
  const w = window as Window & { __mudrak?: Record<string, unknown> };
  w.__mudrak = { ...w.__mudrak, ...api };
}
