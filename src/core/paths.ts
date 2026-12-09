import { IGNORED_NAMES, IGNORED_PREFIX, LIMITS } from './constants';

// Path rules for imports (spec §7.2 steps 2–4). Paths are POSIX, relative to the project root, with
// no leading slash. Pure functions: nothing here reads a file.

export type PathProblem = 'absolute' | 'dot-segment' | 'empty-segment' | 'control-char' | 'too-long' | 'too-deep' | 'name-too-long';

// '\' → '/', every leading './' removed, Unicode NFC. '..' is kept as it is, so checkPath rejects it
// instead of it quietly pointing somewhere else.
export function normalizePath(raw: string): string {
  let path = raw.replace(/\\/g, '/').normalize('NFC');
  while (path.startsWith('./')) path = path.slice(2);
  return path;
}

// The first problem found, in the order the checks run, or null for a usable path. A drive letter
// counts as absolute (an archive made on Windows can hold `C:/x`).
export function checkPath(path: string): PathProblem | null {
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) return 'absolute';
  if ([...path].some(ch => { const code = ch.codePointAt(0) ?? 0; return code < 0x20 || code === 0x7f; })) return 'control-char';
  const segments = path.split('/');
  if (segments.some(s => s === '.' || s === '..')) return 'dot-segment';
  if (segments.some(s => s === '')) return 'empty-segment';
  if ([...path].length > LIMITS.maxPathChars) return 'too-long';
  if (segments.length > LIMITS.maxPathDepth) return 'too-deep';
  if (segments.some(s => [...s].length > LIMITS.maxNameChars)) return 'name-too-long';
  return null;
}

// Version-control folders, dependencies and operating-system litter (spec §7.2 step 4).
export function isIgnoredPath(path: string): boolean {
  const names: readonly string[] = IGNORED_NAMES;
  return path.split('/').some(s => names.includes(s) || s.startsWith(IGNORED_PREFIX));
}

// An imported folder arrives as `p/…`: when every path starts with the same folder, that folder is
// dropped and returned, so it can name the project.
export function stripCommonRoot(paths: string[]): { root: string | null; paths: string[] } {
  const first = paths[0]?.split('/')[0];
  const shared = first !== undefined && paths.every(p => p.includes('/') && p.split('/')[0] === first);
  if (!shared) return { root: null, paths };
  return { root: first, paths: paths.map(p => p.slice(first.length + 1)) };
}

// Paths that would be one file on a case-insensitive disk (macOS, Windows), grouped in input order.
export function findCaseDuplicates(paths: string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const path of paths) {
    const key = path.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), path]);
  }
  return [...groups.values()].filter(group => group.length > 1);
}

export function dirname(p: string): string {
  const slash = p.lastIndexOf('/');
  return slash < 0 ? '' : p.slice(0, slash);
}

export function basename(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1);
}

// Lowercase, without the dot. A leading dot names a file, not an extension (`.gitignore`).
export function extname(p: string): string {
  const name = basename(p);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function joinPath(dir: string, name: string): string {
  return dir === '' ? name : `${dir}/${name}`;
}

// 'a.typ' → 'a (2).typ', 'ch/README' → 'ch/README (2)': a free name next to a taken one, for "Keep
// both" on import and for restoring a trashed file whose path is in use.
export function numberedPath(path: string, n: number): string {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  return dot > slash + 1 ? `${path.slice(0, dot)} (${n})${path.slice(dot)}` : `${path} (${n})`;
}
