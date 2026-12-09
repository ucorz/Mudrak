import { PREVIEW } from '../../core/constants';
import type { PageSize } from '../../core/types';
import type { RenderedPage } from '../../engine/protocol';

// The preview's pages (spec §6.7): one placeholder per page, sized from the page size in pt, and
// the worker's SVG in at most PREVIEW.maxRenderedPages of them, the ones nearest the middle of the
// viewport within one screen above and below it. A page's markup is replaced only when its SVG
// changed, so a recompile that touches one page redraws one page.

export interface PageView {
  readonly list: HTMLElement;
  setDocument(sizes: PageSize[]): void;   // a new document: rendered pages become stale, and a hold ends
  hold(): void;                            // the engine lost the document: keep what is rendered, ask for nothing
  setZoom(zoom: number): void;
  pageCount(): number;
  pageSize(index: number): PageSize | undefined;
  pageTop(index: number): number;          // px from the top of the scroller's content
  pageHeight(index: number): number;       // px
  pageAt(y: number): number;               // the page at content offset y (the nearest one in a gap)
  refresh(): Promise<void>;
  dispose(): void;
}

interface Shown { hash: number; length: number; generation: number }

// FNV-1a: cheap, and enough to tell whether a page's SVG changed.
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// The markup comes only from the worker's renderPages reply (spec §12.2). A <template> parses it
// without running or loading anything; the renderer was asked for no script at all (js: false).
function parseSvg(markup: string): SVGSVGElement | null {
  const template = document.createElement('template');
  template.innerHTML = markup;
  const svg = template.content.firstElementChild;
  return svg instanceof SVGSVGElement ? svg : null;
}

export function createPageView(
  scroller: HTMLElement,
  render: (indices: number[]) => Promise<RenderedPage[]>,
  onError: (err: unknown) => void,
): PageView {
  const list = document.createElement('div');
  list.className = 'preview-pages';
  scroller.append(list);

  let sizes: PageSize[] = [];
  let zoom = 1;
  let generation = 0;
  // A render that failed isn't retried, and isn't reported again, until the next document: every
  // scroll frame would otherwise render the whole document again and repeat the message.
  let failedGeneration = -1;
  // After a watchdog restart the engine holds no document (spec §6.5), so a page dropped now could
  // never be rendered again, and asking for one gets nothing. Until the next document the view keeps
  // the pages it has, at most PREVIEW.maxRenderedPages, and asks for none; the rest stay placeholders.
  let held = false;
  const pages: HTMLElement[] = [];
  const shown = new Map<number, Shown>();
  const inflight = new Set<number>();
  let wanted = new Set<number>();

  const px = (pt: number) => pt * zoom * PREVIEW.pxPerPt;
  const sizePage = (index: number) => {
    const el = pages[index];
    const size = sizes[index];
    if (!el || !size) return;
    el.style.width = `${px(size.width)}px`;
    el.style.height = `${px(size.height)}px`;
    const svg = el.firstElementChild;
    if (svg instanceof SVGSVGElement) {
      svg.setAttribute('width', String(px(size.width)));
      svg.setAttribute('height', String(px(size.height)));
    }
  };

  const pageTop = (index: number) => list.offsetTop + (pages[index]?.offsetTop ?? 0);
  const pageHeight = (index: number) => pages[index]?.offsetHeight ?? 0;
  const pageAt = (y: number) => {
    let lo = 0;
    let hi = pages.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pageTop(mid) + pageHeight(mid) > y) hi = mid;
      else lo = mid + 1;
    }
    return Math.max(0, lo);
  };

  // The pages within one screen above and below the viewport, nearest its middle first.
  const pickWanted = () => {
    const view = scroller.clientHeight;
    if (pages.length === 0 || view === 0) return new Set<number>();
    const top = scroller.scrollTop;
    const middle = top + view / 2;
    const band: number[] = [];
    for (let i = pageAt(top - view); i < pages.length && pageTop(i) < top + 2 * view; i++) band.push(i);
    const distance = (i: number) => Math.abs(pageTop(i) + pageHeight(i) / 2 - middle);
    return new Set(band.sort((a, b) => distance(a) - distance(b)).slice(0, PREVIEW.maxRenderedPages));
  };

  const unrender = (index: number) => {
    pages[index]?.replaceChildren();
    shown.delete(index);
  };

  const place = (page: RenderedPage) => {
    const el = pages[page.index];
    if (!el) return;
    const hash = hashOf(page.svg);
    const before = shown.get(page.index);
    if (before && before.hash === hash && before.length === page.svg.length) {
      before.generation = generation;
      return;
    }
    const svg = parseSvg(page.svg);
    if (!svg) return;
    el.replaceChildren(svg);
    shown.set(page.index, { hash, length: page.svg.length, generation });
    sizePage(page.index);
  };

  // Pages leave as soon as they are no longer wanted, and arrive only while they still are, so no
  // more than PREVIEW.maxRenderedPages are ever rendered at once.
  const refresh = async () => {
    if (held || failedGeneration === generation) return;
    wanted = pickWanted();
    // Deleting the entry being visited is safe while iterating a Map.
    for (const index of shown.keys()) if (!wanted.has(index)) unrender(index);
    const needed = [...wanted].filter(i => !inflight.has(i) && shown.get(i)?.generation !== generation);
    if (needed.length === 0) return;
    const asked = generation;
    for (const i of needed) inflight.add(i);
    try {
      const rendered = await render(needed);
      if (asked !== generation) return;
      for (const page of rendered) if (wanted.has(page.index)) place(page);
    } catch (err) {
      if (asked !== generation || failedGeneration === asked) return;
      failedGeneration = asked;
      onError(err);
    } finally {
      if (asked === generation) for (const i of needed) inflight.delete(i);
    }
  };

  let frame = 0;
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      void refresh();
    });
  };
  const observer = new IntersectionObserver(schedule, { root: scroller, rootMargin: '100% 0px' });
  const resizeObserver = new ResizeObserver(schedule);
  resizeObserver.observe(scroller);
  scroller.addEventListener('scroll', schedule, { passive: true });

  return {
    list,
    setDocument(next) {
      held = false;
      generation += 1;
      inflight.clear();
      sizes = next;
      while (pages.length > sizes.length) {
        const el = pages.pop();
        if (el) {
          observer.unobserve(el);
          el.remove();
        }
        shown.delete(pages.length);
      }
      while (pages.length < sizes.length) {
        const el = document.createElement('div');
        el.className = 'preview-page';
        el.dataset.testid = 'page';
        el.dataset.index = String(pages.length);
        pages.push(el);
        list.append(el);
        observer.observe(el);
      }
      pages.forEach((_, i) => sizePage(i));
      schedule();
    },
    setZoom(next) {
      zoom = next;
      pages.forEach((_, i) => sizePage(i));
      schedule();
    },
    hold() {
      held = true;
    },
    pageCount: () => pages.length,
    pageSize: index => sizes[index],
    pageTop,
    pageHeight,
    pageAt,
    refresh,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      scroller.removeEventListener('scroll', schedule);
      list.remove();
    },
  };
}
