import { createTypstRenderer, type RenderSession } from '@myriaddreamin/typst.ts/renderer';
import type { PageSize } from '../core/types';
import type { RenderedPage } from './protocol';
import { splitSvgPages, type SvgPages } from './svg-pages';

export interface EngineRenderer {
  openSession(): Promise<void>;
  load(vector: Uint8Array): PageSize[];
  pages(): PageSize[];
  renderPages(indices: number[]): Promise<RenderedPage[]>;
}

// Every part but `js` (spec §6.7, §12.2): without data_selection the renderer adds a script, and
// when it is given, all four fields are required (engine notes).
const SELECTION = { body: true, defs: true, css: true, js: false };

// One render session per open project (engine notes, Renderer): runWithSession keeps the session
// alive while its callback's promise is pending, so that promise resolves only when the next
// project opens. After each good compile the new vector artifact replaces the session's document.
export async function createEngineRenderer(wasmUrl: string): Promise<EngineRenderer> {
  const renderer = createTypstRenderer();
  await renderer.init({ getModule: () => wasmUrl });

  let session: RenderSession | null = null;
  let hasDocument = false;
  let closeSession: (() => void) | null = null;
  // The current document as one SVG per page, made on the first request after each load. Splitting
  // one full SVG was chosen over a window per page (DECISIONS.md, M1-T08).
  let split: SvgPages | null = null;

  const pages = (): PageSize[] =>
    session && hasDocument ? session.retrievePagesInfo().map(p => ({ width: p.width, height: p.height })) : [];

  return {
    openSession() {
      closeSession?.();
      return new Promise<void>((opened, failed) => {
        renderer.runWithSession(s => new Promise<void>(closed => {
          session = s;
          hasDocument = false;
          split = null;
          closeSession = () => {
            session = null;
            closed();
          };
          opened();
        })).catch(failed);
      });
    },
    load(vector) {
      if (!session) throw new Error('No project is open in the renderer.');
      renderer.manipulateData({ renderSession: session, action: 'reset', data: vector });
      hasDocument = true;
      split = null;
      return pages();
    },
    pages,
    async renderPages(indices) {
      if (!session || !hasDocument) return [];
      split ??= splitSvgPages(await renderer.renderSvg({ renderSession: session, data_selection: SELECTION }), pages());
      const doc = split;
      return [...new Set(indices)].filter(i => i >= 0 && i < doc.pageCount).map(index => ({ index, svg: doc.page(index) }));
    },
  };
}
