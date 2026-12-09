import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderedPage } from '../../engine/protocol';
import { createPageView } from './pages';

// Just enough DOM for the page view in Node (the tests run without a DOM library): elements with
// children and inline sizes, laid out one under another by their style height.
class FakeElement {
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  className = '';
  scrollTop = 0;
  clientHeight = 0;
  get firstElementChild() { return this.children[0] ?? null; }
  append(...nodes: FakeElement[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes: FakeElement[]) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }
  setAttribute() { return undefined; }
  addEventListener() { return undefined; }
  removeEventListener() { return undefined; }
  get offsetHeight() { return Number.parseFloat(this.style.height ?? '0') || 0; }
  get offsetTop() {
    let top = 0;
    for (const sibling of this.parent?.children ?? []) {
      if (sibling === this) break;
      top += sibling.offsetHeight;
    }
    return top;
  }
}
class FakeSvg extends FakeElement {
  constructor(readonly markup: string) { super(); }
}
class NoObserver {
  observe() { return undefined; }
  unobserve() { return undefined; }
  disconnect() { return undefined; }
}

const markupOf = (page: FakeElement | undefined) => (page?.firstElementChild instanceof FakeSvg ? page.firstElementChild.markup : null);

// Ten pages of 450 × 450 pt, 600 px tall at zoom 1, in a 600 px viewport: at the top, pages 0 and 1
// are in the render band (one screen above and below the viewport).
function setup() {
  const scroller = new FakeElement();
  scroller.clientHeight = 600;
  const asked: number[][] = [];
  const render = vi.fn(async (indices: number[]): Promise<RenderedPage[]> => {
    asked.push([...indices].sort((a, b) => a - b));
    return indices.map(index => ({ index, svg: `<svg>page ${index}</svg>` }));
  });
  const view = createPageView(scroller as unknown as HTMLElement, render, () => undefined);
  view.setDocument(Array.from({ length: 10 }, () => ({ width: 450, height: 450 })));
  const pages = () => scroller.children[0]?.children ?? [];
  return { scroller, view, render, asked, pages };
}

describe('page view', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag !== 'template') return new FakeElement();
        const content = { firstElementChild: null as FakeElement | null };
        return { content, set innerHTML(markup: string) { content.firstElementChild = markup.startsWith('<svg') ? new FakeSvg(markup) : null; } };
      },
    });
    vi.stubGlobal('SVGSVGElement', FakeSvg);
    vi.stubGlobal('IntersectionObserver', NoObserver);
    vi.stubGlobal('ResizeObserver', NoObserver);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('renders the pages near the viewport, and drops the ones that leave it', async () => {
    const { scroller, view, asked, pages } = setup();
    await view.refresh();
    expect(asked).toEqual([[0, 1]]);
    expect(markupOf(pages()[0])).toBe('<svg>page 0</svg>');
    scroller.scrollTop = 3000;
    await view.refresh();
    expect(markupOf(pages()[0])).toBeNull();
    expect(asked.at(-1)).toEqual([4, 5, 6]);
  });

  // M3-T08 (spec §6.5): after a watchdog restart the engine holds no document, so pages dropped now
  // could never come back. Held, the view keeps what it shows and asks for nothing.
  it('a refresh while held keeps the rendered pages and asks the engine for nothing', async () => {
    const { scroller, view, render, pages } = setup();
    await view.refresh();
    view.hold();
    scroller.scrollTop = 3000;
    await view.refresh();
    scroller.scrollTop = 0;
    await view.refresh();
    expect(markupOf(pages()[0])).toBe('<svg>page 0</svg>');
    expect(markupOf(pages()[1])).toBe('<svg>page 1</svg>');
    expect(markupOf(pages()[5])).toBeNull();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('the next document ends the hold', async () => {
    const { scroller, view, asked } = setup();
    await view.refresh();
    view.hold();
    view.setDocument(Array.from({ length: 10 }, () => ({ width: 450, height: 450 })));
    scroller.scrollTop = 3000;
    await view.refresh();
    expect(asked.at(-1)).toEqual([4, 5, 6]);
  });
});
