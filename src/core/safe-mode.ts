// Safe mode (spec §9.3): a counter goes up at every start and is reset once the app has run for a
// while. A start that finds it at 2 follows two starts that never got that far, so it opens without
// auto-compile and auto-sync. A count that can't be read counts as 0.
export function bootDecision(count: number): { safeMode: boolean; next: number } {
  const starts = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return { safeMode: starts >= 2, next: starts + 1 };
}
