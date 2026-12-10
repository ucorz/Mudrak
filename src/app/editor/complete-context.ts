// What the editor can complete at the cursor (spec §9.1, M4-T01): a project path inside image(),
// include, import, read() or bibliography(), a package spec after import, or a sym.* name. Pure, so
// the rules are tested without an editor; only the text before the cursor on its line counts.

export type PathFn = 'image' | 'include' | 'import' | 'read' | 'bibliography';
export type CompletionCtx =
  | { kind: 'path'; from: number; prefix: string; fn: PathFn }
  | { kind: 'package'; from: number; prefix: string }
  | { kind: 'sym'; from: number; prefix: string }
  | { kind: 'none' };

// The file types each function reads; null means any file.
export const PATH_EXT: Record<PathFn, readonly string[] | null> = {
  image: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'pdf'],
  include: ['typ'],
  import: ['typ'],
  read: null,
  bibliography: ['bib', 'yml', 'yaml'],
};

const PACKAGE_RE = /#?import\s+"(@preview\/[^"]*)$/;
const CALL_PATH_RE = /\b(image|read|bibliography)\(\s*"([^"]*)$/;
const STATEMENT_PATH_RE = /#?(include|import)\s+"([^"]*)$/;
const SYM_RE = /\bsym\.([A-Za-z0-9.]*)$/;

export function completionContextAt(lineText: string, col: number, lineStart: number): CompletionCtx {
  const before = lineText.slice(0, col);
  const at = (prefix: string) => lineStart + col - prefix.length;
  const pkg = PACKAGE_RE.exec(before);
  if (pkg) return { kind: 'package', from: at(pkg[1]), prefix: pkg[1] };
  const path = CALL_PATH_RE.exec(before) ?? STATEMENT_PATH_RE.exec(before);
  if (path) return { kind: 'path', from: at(path[2]), prefix: path[2], fn: path[1] as PathFn };
  const sym = SYM_RE.exec(before);
  if (sym) return { kind: 'sym', from: at(sym[1]), prefix: sym[1] };
  return { kind: 'none' };
}

const takes = (path: string, ext: readonly string[] | null) => {
  if (ext === null) return true;
  const dot = path.lastIndexOf('.');
  return dot > path.lastIndexOf('/') && ext.includes(path.slice(dot + 1).toLowerCase());
};
const az = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// A leading `/` means the project root, as in Typst; otherwise a path is relative to the current
// file's folder, and only files inside that folder are offered. The current file never is.
export function pathCandidates(prefix: string, files: string[], fromFile: string, fn: PathFn): string[] {
  const slash = fromFile.lastIndexOf('/');
  const folder = slash < 0 ? '' : fromFile.slice(0, slash + 1);
  const ext = PATH_EXT[fn];
  const fromRoot = prefix.startsWith('/');
  return files
    .filter(path => path !== fromFile && takes(path, ext) && (fromRoot || path.startsWith(folder)))
    .map(path => (fromRoot ? `/${path}` : path.slice(folder.length)))
    .filter(candidate => candidate.startsWith(prefix))
    .sort(az);
}
