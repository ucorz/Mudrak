import { checkPath } from '../../core/paths';

// Names for new, renamed and duplicated files and folders (spec §7.1).

// 'a.typ' → 'a copy.typ', then 'a copy 2.typ', and so on; a folder or a name without an extension
// gets ' copy' at the end.
export function copyName(path: string, existing: Set<string>): string {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  const [stem, ext] = dot > slash + 1 ? [path.slice(0, dot), path.slice(dot)] : [path, ''];
  for (let n = 1; ; n++) {
    const candidate = `${stem} copy${n === 1 ? '' : ` ${n}`}${ext}`;
    if (!existing.has(candidate)) return candidate;
  }
}

// One path segment that passes the import rules. A backslash is refused too: an import turns it
// into a folder separator.
export function isValidName(name: string): boolean {
  return name !== '' && !name.includes('/') && !name.includes('\\') && checkPath(name) === null;
}
