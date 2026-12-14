// When to nudge the user about losing data (spec §8.4): Safari's 7-day storage cap, and a project
// that changed but has no copy outside this browser.

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Safari, not a browser that only shares its engine: Chrome, Edge, Firefox and Opera all keep
// "Safari/" in the string, and on iOS they say CriOS, FxiOS, EdgiOS or OPiOS instead.
export function isSafariUA(ua: string): boolean {
  return /\bSafari\//.test(ua) && !/\b(Chrome|Chromium|Edg|EdgA|EdgiOS|OPR|CriOS|FxiOS|OPiOS|Firefox)\//.test(ua);
}

export function shouldShowSafariNotice(i: { isSafari: boolean; persisted: boolean; lastShownAt?: number; now: number }): boolean {
  if (!i.isSafari || i.persisted) return false;
  return i.lastShownAt === undefined || i.now - i.lastShownAt >= WEEK_MS;
}

// A project unchanged since it was made (a template, a new or imported project) holds nothing of the
// user's yet, so it needs no copy (M6-U3).
export function needsBackupReminder(i: { createdAt?: number; updatedAt: number; lastSafeCopyAt?: number; now: number }): boolean {
  if (i.createdAt !== undefined && i.updatedAt <= i.createdAt) return false;
  if (i.now - i.updatedAt >= WEEK_MS) return false;
  return i.lastSafeCopyAt === undefined || i.now - i.lastSafeCopyAt >= WEEK_MS;
}
