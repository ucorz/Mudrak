import type { PageSize } from '../core/types';

// Splits the renderer's whole-document SVG into one SVG per page (spec §6.7). typst.ts 0.8.0-rc4
// has no per-page SVG call: renderSvg ignores `window`, and the session's render_in_window returns
// the whole document with empty stand-ins and no data_selection (DECISIONS.md, M1-T08).
//
// The document SVG is a root <svg>, a head (the typst.ts style, then <defs> sections for glyphs and
// for gradients, clip paths and tilings, then another style), and one <g class="typst-page"> per
// page. Each page gets the head with only the definitions it uses, sorted by id: the renderer
// reorders definitions between compiles, and a page whose content didn't change must give the
// same markup, so the preview can skip it.

export interface SvgPages {
  readonly pageCount: number;
  page(index: number): string;
}

interface Def { id: string | null; markup: string; refs: string[] }
type HeadPart = { raw: string } | { open: string; defs: Def[] };

const ROOT = /^\s*<svg\b([^>]*)>/;
const PAGE_START = '<g class="typst-page"';
const PAGE_ORIGIN = /^<g class="typst-page" transform="translate\(([-+.\deE]+), ([-+.\deE]+)\)"/;
const NAMESPACES = /\sxmlns(?::[\w-]+)?="[^"]*"/g;
// A start or end tag; attribute values are quoted and may contain '>'.
const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/g;
const ID = /^<[^>]*?\sid="([^"]+)"/;
const REF = /(?:href="#|url\(#)([^")]+)/g;
// typst.ts draws an internal link as an inline click handler, which the CSP blocks (and reports).
// It becomes a `#loc-<page>x<x>x<y>` link, the hash typst.ts's own script uses, which the
// preview's link guard turns into a scroll (src/app/preview/links.ts).
const LOCATION_LINK = /xlink:href="#" onclick="handleTypstLocation\(this, (\d+), ([-+.\deE]+), ([-+.\deE]+)\); return false"/g;

const unexpected = (what: string) => new Error(`Unexpected SVG from the renderer: ${what}.`);
const refsOf = (markup: string) => [...markup.matchAll(REF)].map(m => m[1]);

// The top-level elements of a run of markup, each as one string.
function topLevel(markup: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (const m of markup.matchAll(TAG)) {
    const [tag, close, , , selfClosing] = m;
    if (close) {
      depth -= 1;
      if (depth < 0) throw unexpected('an unmatched end tag');
      if (depth === 0) out.push(markup.slice(start, m.index + tag.length));
    } else {
      if (depth === 0) start = m.index;
      if (!selfClosing) depth += 1;
      else if (depth === 0) out.push(tag);
    }
  }
  if (depth !== 0) throw unexpected('an unclosed element');
  return out;
}

function parseHead(head: string): HeadPart[] {
  return topLevel(head).map(part => {
    if (!part.startsWith('<defs')) return { raw: part };
    const open = part.slice(0, part.indexOf('>') + 1);
    const inner = part.slice(open.length, part.length - '</defs>'.length);
    return { open, defs: topLevel(inner).map(markup => ({ id: ID.exec(markup)?.[1] ?? null, markup, refs: refsOf(markup) })) };
  });
}

// Every id the page uses, directly or through a definition (a tiling can use glyphs).
function usedIds(page: string, byId: Map<string, Def>): Set<string> {
  const used = new Set<string>();
  const queue = refsOf(page);
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (used.has(id)) continue;
    used.add(id);
    queue.push(...(byId.get(id)?.refs ?? []));
  }
  return used;
}

const byIdOrder = (a: Def, b: Def) => {
  const [x, y] = [a.id ?? '', b.id ?? ''];
  return x < y ? -1 : x > y ? 1 : 0;
};

export function splitSvgPages(rendered: string, sizes: PageSize[]): SvgPages {
  // Location links can sit in definitions too (a link inside a tiling), so the whole SVG is rewritten.
  const svg = rendered.replace(LOCATION_LINK, 'xlink:href="#loc-$1x$2x$3"');
  const root = ROOT.exec(svg);
  if (!root) throw unexpected('no root element');
  const end = svg.lastIndexOf('</svg>');
  const starts: number[] = [];
  for (let at = svg.indexOf(PAGE_START, root[0].length); at !== -1 && at < end; at = svg.indexOf(PAGE_START, at + 1)) starts.push(at);
  if (starts.length !== sizes.length) {
    throw new Error(`The renderer drew ${starts.length} pages, but the document has ${sizes.length} pages.`);
  }

  const head = parseHead(svg.slice(root[0].length, starts[0] ?? end));
  const byId = new Map<string, Def>();
  for (const part of head) if ('defs' in part) for (const def of part.defs) if (def.id) byId.set(def.id, def);
  const namespaces = (root[1].match(NAMESPACES) ?? []).join('');
  const cache: string[] = [];

  const build = (index: number) => {
    const body = svg.slice(starts[index], starts[index + 1] ?? end);
    if (!body.endsWith('</g>')) throw unexpected(`page ${index + 1} is not one group`);
    const origin = PAGE_ORIGIN.exec(body);
    if (!origin) throw unexpected(`page ${index + 1} has no position`);
    const used = usedIds(body, byId);
    const headFor = head.map(part => {
      if ('raw' in part) return part.raw;
      const kept = part.defs.filter(def => def.id === null || used.has(def.id));
      const unnamed = kept.filter(def => def.id === null);
      const named = kept.filter(def => def.id !== null).sort(byIdOrder);
      return `${part.open}${[...unnamed, ...named].map(def => def.markup).join('')}</defs>`;
    }).join('');
    const { width, height } = sizes[index];
    return `<svg class="typst-doc" viewBox="${origin[1]} ${origin[2]} ${width} ${height}" width="${width}" height="${height}"${namespaces}>${headFor}${body}</svg>`;
  };

  return {
    pageCount: starts.length,
    page(index) {
      if (index < 0 || index >= starts.length) throw new RangeError(`There is no page ${index + 1}.`);
      cache[index] ??= build(index);
      return cache[index];
    },
  };
}
