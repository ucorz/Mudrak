// The preview's one delegated link handler (spec §6.7, §12.2). Rendered pages can carry any link a
// document author wrote, so the browser never follows one by itself: internal links scroll the
// preview, http, https and mailto open in a new tab without an opener, and the rest are blocked.

export type LinkKind = 'internal' | 'external' | 'blocked';
export interface PreviewLocation { page: number; x: number; y: number }   // page is 0-based, x and y in pt

// The guard announces internal links with this event on the container; the preview scrolls.
export const LOCATION_EVENT = 'preview-location';

const XLINK = 'http://www.w3.org/1999/xlink';
const EXTERNAL = new Set(['http:', 'https:', 'mailto:']);
// The worker rewrites typst.ts's location links to `#loc-<page>x<x>x<y>` (page 1-based, pt), the
// same hash typst.ts's own script uses (src/engine/svg-pages.ts).
const LOCATION = /^#loc-(\d+)(?:x([-+.\deE]+)x([-+.\deE]+))?$/;

export function classifyHref(href: string): LinkKind {
  if (href.startsWith('#')) return 'internal';
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return 'blocked';
  }
  return EXTERNAL.has(url.protocol) ? 'external' : 'blocked';
}

export function parseLocation(href: string): PreviewLocation | null {
  const m = LOCATION.exec(href);
  if (!m) return null;
  const page = Number(m[1]) - 1;
  const x = m[2] === undefined ? 0 : Number(m[2]);
  const y = m[3] === undefined ? 0 : Number(m[3]);
  if (page < 0 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { page, x, y };
}

const hrefOf = (link: Element) => link.getAttribute('href') ?? link.getAttributeNS(XLINK, 'href') ?? '';

// WebKit hit-tests a page's text-selection layer (HTML in a foreignObject) above the link areas, so
// a click on a link's text lands on that layer instead of the link. The link under the pointer is
// then looked up, unless the click ended a text selection.
function linkUnder(container: HTMLElement, e: MouseEvent): Element | null {
  if (e.type !== 'click' || !(e.target instanceof Node) || !container.contains(e.target)) return null;
  if (!(container.ownerDocument.getSelection()?.isCollapsed ?? true)) return null;
  for (const el of container.ownerDocument.elementsFromPoint(e.clientX, e.clientY)) {
    const link = el.closest('a');
    if (link && container.contains(link)) return link;
  }
  return null;
}

export function installLinkGuard(container: HTMLElement, onBlocked: () => void): () => void {
  // The capture phase runs before anything on the link itself, and stopping the event there keeps
  // it from ever reaching the link.
  const handle = (e: MouseEvent) => {
    const target = e.target instanceof Element ? e.target.closest('a') : null;
    const link = target ?? linkUnder(container, e);
    if (!link || !container.contains(link)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type !== 'click') return;   // a middle click opens nothing
    const href = hrefOf(link);
    const kind = classifyHref(href);
    if (kind === 'external') {
      window.open(href, '_blank', 'noopener,noreferrer');
    } else if (kind === 'blocked') {
      onBlocked();
    } else {
      const location = parseLocation(href);
      if (location) container.dispatchEvent(new CustomEvent<PreviewLocation>(LOCATION_EVENT, { detail: location }));
    }
  };
  container.addEventListener('click', handle, true);
  container.addEventListener('auxclick', handle, true);
  return () => {
    container.removeEventListener('click', handle, true);
    container.removeEventListener('auxclick', handle, true);
  };
}
