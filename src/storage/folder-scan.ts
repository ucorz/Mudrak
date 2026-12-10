import { LIMITS } from '../core/constants';
import { checkPath, isIgnoredPath } from '../core/paths';

// A live folder's files as a scan sees them (spec §7.5): pure functions, so the rules can be tested
// without a disk. Paths are POSIX, relative to the folder.

export interface ScanInfo { size: number; lastModified: number }

const az = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Each list sorted. A file counts as changed when its size or its time differs.
export function diffScan(known: Map<string, ScanInfo>, scanned: Map<string, ScanInfo>): { added: string[]; removed: string[]; changed: string[] } {
  const added = [...scanned.keys()].filter(path => !known.has(path)).sort(az);
  const removed = [...known.keys()].filter(path => !scanned.has(path)).sort(az);
  const changed = [...scanned].filter(([path, now]) => {
    const was = known.get(path);
    return was !== undefined && (was.size !== now.size || was.lastModified !== now.lastModified);
  }).map(([path]) => path).sort(az);
  return { added, removed, changed };
}

// A file changed on disk reloads, unless it has edits here that aren't on disk yet.
export function externalChangeAction(i: { changedOnDisk: boolean; localDirty: boolean }): 'none' | 'reload' | 'conflict' {
  if (!i.changedOnDisk) return 'none';
  return i.localDirty ? 'conflict' : 'reload';
}

// Chromium writes a file through `<name>.crswap` and renames it when the write ends; one left behind
// by an interrupted write is never a project file.
const SWAP = '.crswap';

// The files a live folder shows, with the import's rules (spec §7.2): no ignored or unsafe paths, no
// file over the size limit, and in path order only as many files and bytes as a project may hold.
type Limits = { maxFileBytes: number; maxFilesPerProject: number; maxProjectBytes: number };
export function keepScanned(files: Map<string, ScanInfo>, limits: Limits = LIMITS): Map<string, ScanInfo> {
  const kept = new Map<string, ScanInfo>();
  let bytes = 0;
  for (const path of [...files.keys()].sort(az)) {
    const info = files.get(path);
    if (!info || isIgnoredPath(path) || path.endsWith(SWAP) || checkPath(path) !== null || info.size > limits.maxFileBytes) continue;
    if (kept.size >= limits.maxFilesPerProject || bytes + info.size > limits.maxProjectBytes) continue;
    kept.set(path, info);
    bytes += info.size;
  }
  return kept;
}

const pad = (n: number) => String(n).padStart(2, '0');

// "Keep both" saves the other side's version next to the file: 'chapters/intro (disk copy 2026-12-05
// 1430).typ', in local time. A leading dot names a file, not an extension. A long name is shortened
// so the copy's name and path stay within what a file may have (checkPath).
export function conflictCopyName(path: string, label: string, d: Date, limits: { maxNameChars: number; maxPathChars: number } = LIMITS): string {
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  const end = dot > slash + 1 ? dot : path.length;
  const dir = path.slice(0, slash + 1);
  const ext = path.slice(end);
  const suffix = ` (${label} copy ${stamp})`;
  const fixed = [...suffix].length + [...ext].length;
  const room = Math.max(1, Math.min(limits.maxNameChars - fixed, limits.maxPathChars - [...dir].length - fixed));
  return `${dir}${Array.from(path.slice(slash + 1, end)).slice(0, room).join('')}${suffix}${ext}`;
}
