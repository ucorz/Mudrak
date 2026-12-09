import { LIMITS } from '../core/constants';
import { checkPath, isIgnoredPath, normalizePath, stripCommonRoot } from '../core/paths';
import type { ImportEntry } from './collect';

// Steps 2–5 of an import (spec §7.2): which entries go in, decided from paths and sizes alone. Pure,
// and it never calls read(). Entries are taken in sorted path order, so the same files always give
// the same plan.

export type SkipReason = 'too-large' | 'hidden' | 'unsafe-path' | 'case-duplicate' | 'project-limit';
export interface ImportPlan { projectName: string | null; accepted: ImportEntry[]; skipped: { path: string; reason: SkipReason; detail?: string }[]; totalBytes: number }

const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

export function planImport(entries: ImportEntry[], opts: { existingPaths?: string[]; existingBytes?: number; limits?: typeof LIMITS } = {}): ImportPlan {
  const limits = opts.limits ?? LIMITS;
  const existing = opts.existingPaths ?? [];
  const normalized = entries.map(e => normalizePath(e.path));
  // An imported folder arrives as `Folder/…`; its name becomes the project's. Hidden entries are
  // skipped below, so they don't count: a Mac's zip has __MACOSX/ beside the folder.
  // A shared first segment counts as the folder only if it is a valid name: an empty one (absolute
  // paths), `..` or a drive letter would otherwise be stripped and let those paths in (review M2-R).
  const shared = stripCommonRoot(normalized.filter(p => !isIgnoredPath(p))).root;
  const root = shared !== null && checkPath(shared) === null ? shared : null;
  const strip = (p: string) => (root !== null && p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p);
  const items = entries.map((e, i) => ({ path: strip(normalized[i]), size: e.size, read: () => e.read() })).sort(byPath);

  const accepted: ImportEntry[] = [];
  const skipped: ImportPlan['skipped'] = [];
  let totalBytes = 0;
  // Lowercased paths, so `Fig.png` next to `fig.png` is caught: they'd be one file on macOS and
  // Windows. A path equal to an existing one is a name clash for runImport to ask about, not this.
  const acceptedLower = new Map<string, string>();
  const existingLower = new Map(existing.map(p => [p.toLowerCase(), p]));

  for (const item of items) {
    const lower = item.path.toLowerCase();
    const problem = checkPath(item.path);
    const twin = acceptedLower.get(lower) ?? (existingLower.get(lower) !== item.path ? existingLower.get(lower) : undefined);
    if (isIgnoredPath(item.path)) skipped.push({ path: item.path, reason: 'hidden' });
    else if (problem) skipped.push({ path: item.path, reason: 'unsafe-path', detail: problem });
    else if (item.size > limits.maxFileBytes) skipped.push({ path: item.path, reason: 'too-large', detail: `${item.size} bytes` });
    else if (twin !== undefined) skipped.push({ path: item.path, reason: 'case-duplicate', detail: twin });
    else if (existing.length + accepted.length >= limits.maxFilesPerProject || (opts.existingBytes ?? 0) + totalBytes + item.size > limits.maxProjectBytes) {
      skipped.push({ path: item.path, reason: 'project-limit' });
    } else {
      accepted.push(item);
      acceptedLower.set(lower, item.path);
      totalBytes += item.size;
    }
  }
  return { projectName: root, accepted, skipped, totalBytes };
}
