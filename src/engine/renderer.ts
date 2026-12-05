import { createTypstRenderer, type RenderSession } from '@myriaddreamin/typst.ts/renderer';
import type { PageSize } from '../core/types';

export interface EngineRenderer {
  openSession(): Promise<void>;
  load(vector: Uint8Array): PageSize[];
  pages(): PageSize[];
}

// One render session per open project (engine notes, Renderer): runWithSession keeps the session
// alive while its callback's promise is pending, so that promise resolves only when the next
// project opens. After each good compile the new vector artifact replaces the session's document.
export async function createEngineRenderer(wasmUrl: string): Promise<EngineRenderer> {
  const renderer = createTypstRenderer();
  await renderer.init({ getModule: () => wasmUrl });

  let session: RenderSession | null = null;
  let hasDocument = false;
  let closeSession: (() => void) | null = null;

  const pages = (): PageSize[] =>
    session && hasDocument ? session.retrievePagesInfo().map(p => ({ width: p.width, height: p.height })) : [];

  return {
    openSession() {
      closeSession?.();
      return new Promise<void>((opened, failed) => {
        renderer.runWithSession(s => new Promise<void>(closed => {
          session = s;
          hasDocument = false;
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
      return pages();
    },
    pages,
  };
}
