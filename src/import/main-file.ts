import { extname, joinPath } from '../core/paths';

// Main-file detection on import, spec §7.1 rules 1–5; rule 6 (none) is null, and the Explorer asks.

// A–Z ignoring case, with a fixed order for names that differ only by case.
const az = (a: string, b: string) => {
  const [la, lb] = [a.toLowerCase(), b.toLowerCase()];
  if (la !== lb) return la < lb ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};
const tidy = (p: string) => p.replace(/^(\.\/)+/, '').replace(/\/+$/, '');

// `path` joined with `entrypoint` from the [template] table only: the [package] table has an
// `entrypoint` too, which is the package's library, not a document.
function templateEntry(toml: string): string | null {
  let inTemplate = false;
  const found: Record<string, string> = {};
  for (const line of toml.split(/\r?\n/)) {
    const header = /^\s*\[([^\]]+)\]/.exec(line);
    if (header) {
      inTemplate = header[1].trim() === 'template';
      continue;
    }
    const pair = /^\s*(path|entrypoint)\s*=\s*"([^"]+)"/.exec(line);
    if (inTemplate && pair) found[pair[1]] = pair[2];
  }
  return found.entrypoint ? joinPath(tidy(found.path ?? ''), tidy(found.entrypoint)) : null;
}

export function detectMainFile(paths: string[], typstToml?: string): string | null {
  if (paths.includes('main.typ')) return 'main.typ';
  const template = typstToml ? templateEntry(typstToml) : null;
  if (template && paths.includes(template)) return template;
  const typ = paths.filter(p => extname(p) === 'typ');
  const depth = (p: string) => p.split('/').length;
  // The root ones come first (depth 1), A–Z; then the shallowest anywhere, A–Z among equals.
  return [...typ].sort((a, b) => depth(a) - depth(b) || az(a, b))[0] ?? null;
}
