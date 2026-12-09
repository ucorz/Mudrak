import { dirname } from './paths';

// The Outline (spec §9.2, M4-T03): headings read from the source, following `#include` from the main
// file. A light line scanner, not a Typst parser: it skips raw blocks (```), `/* … */` comments and
// `//` comment lines, and reads `= Heading` lines and `#heading(…)[…]` calls.

export interface Heading { level: number; text: string; path: string; line: number }   // line is 1-based

type Found = { heading: Heading } | { include: string };

const HEADING_RE = /^\s*(=+)\s+(.+?)\s*(<[\w:.-]+>)?\s*$/;
const HEADING_CALL_RE = /#heading(?:\(([^)]*)\))?\[([^\]]*)\]/;
const INCLUDE_RE = /\binclude\s+"([^"]+)"/g;

// Each line's text outside block comments, with its number, or none inside raw blocks and comments.
// Typst's block comments nest, so their depth is counted.
function* visibleLines(text: string): Generator<[string, number]> {
  let depth = 0;
  let raw = false;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    let visible = '';
    const line = lines[i];
    for (let at = 0; at < line.length;) {
      const two = line.slice(at, at + 2);
      if (two === '/*' && !raw) { depth += 1; at += 2; continue; }
      if (two === '*/' && depth > 0) { depth -= 1; at += 2; continue; }
      if (depth === 0) visible += line[at];
      at += 1;
    }
    const fences = visible.match(/```/g)?.length ?? 0;
    if (raw || fences > 0) {
      if (fences % 2 === 1) raw = !raw;
      continue;
    }
    if (visible.trim() !== '' && !visible.trimStart().startsWith('//')) yield [visible, i + 1];
  }
}

function* scan(text: string, path: string): Generator<Found> {
  for (const [line, number] of visibleLines(text)) {
    const heading = HEADING_RE.exec(line);
    const call = heading ? null : HEADING_CALL_RE.exec(line);
    if (heading) yield { heading: { level: heading[1].length, text: heading[2], path, line: number } };
    else if (call) yield { heading: { level: Number(/\blevel\s*:\s*(\d+)/.exec(call[1] ?? '')?.[1] ?? 1), text: call[2].trim(), path, line: number } };
    for (const include of line.matchAll(INCLUDE_RE)) {
      const target = resolveRelative(path, include[1]);
      if (target !== null) yield { include: target };
    }
  }
}

export function extractHeadings(text: string, path: string): Heading[] {
  return [...scan(text, path)].flatMap(found => ('heading' in found ? [found.heading] : []));
}

// A path as Typst resolves it: from the including file's folder, or from the project root after `/`.
export function resolveRelative(fromPath: string, target: string): string | null {
  const parts = target.startsWith('/') ? [] : dirname(fromPath).split('/').filter(Boolean);
  for (const part of target.split('/')) {
    if (part === '' || part === '.') continue;
    if (part !== '..') parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.length > 0 ? parts.join('/') : null;
}

export function includeTargets(text: string, fromPath: string): string[] {
  return [...scan(text, fromPath)].flatMap(found => ('include' in found ? [found.include] : []));
}

// Depth-first in document order: an included file's headings come where its #include is. Each file
// is read once, so an include cycle ends; a file that can't be read adds nothing.
export function buildOutline(mainFile: string, read: (path: string) => string | undefined): Heading[] {
  const seen = new Set<string>();
  const out: Heading[] = [];
  const visit = (path: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    const text = read(path);
    if (text === undefined) return;
    for (const found of scan(text, path)) {
      if ('heading' in found) out.push(found.heading);
      else visit(found.include);
    }
  };
  visit(mainFile);
  return out;
}
