import { ENGINE } from '../core/constants';
import { normalizeDiagnostic } from '../core/diagnostics';
import { createEngineCompiler, type EngineCompiler } from './compiler';
import { fontLoader } from './fonts';
import type { FromEngine, ToEngine } from './protocol';
import { createEngineRenderer, type EngineRenderer } from './renderer';

// The only place typst.ts runs (spec §6.1). Messages are handled one at a time, in order, so an
// update that arrives during a compile applies to the next compile, never halfway through this one.

let compiler: EngineCompiler | null = null;
let renderer: EngineRenderer | null = null;

const send = (msg: FromEngine, transfer: Transferable[] = []) => postMessage(msg, transfer);
const engine = () => {
  if (!compiler || !renderer) throw new Error('The engine is not ready yet.');
  return { compiler, renderer };
};

async function handle(msg: ToEngine): Promise<void> {
  switch (msg.t) {
    case 'init': {
      const fonts = await fontLoader(msg.fontManifestUrl, (loaded, total) => send({ t: 'progress', phase: 'fonts', loaded, total }));
      compiler = await createEngineCompiler(msg.module, fonts);
      renderer = await createEngineRenderer(msg.rendererUrl);
      await renderer.openSession();
      send({ t: 'ready', typstVersion: ENGINE.typstVersion });
      return;
    }
    case 'openProject': {
      const e = engine();
      // The new session opens first, so a project that fails to load halfway never shows the
      // previous project's pages.
      await e.renderer.openSession();
      // A different font key makes the next request start a new compiler with these fonts (spec §5).
      e.compiler.openProject(msg.files, msg.packages, { key: msg.fontKey, data: msg.fonts });
      return;
    }
    case 'updateFile':
      engine().compiler.updateFile(msg.file);
      return;
    case 'removeFile':
      engine().compiler.removeFile(msg.path);
      return;
    case 'compile': {
      const e = engine();
      const started = performance.now();
      const out = await e.compiler.compile(msg.mainFile, msg.inputs);
      const diagnostics = out.diagnostics.map(normalizeDiagnostic);
      // A failed compile keeps the last good document in the session, so its pages stay valid.
      const pages = out.result ? e.renderer.load(out.result) : e.renderer.pages();
      const ok = out.result !== undefined && !diagnostics.some(d => d.severity === 'error');
      send({ t: 'compiled', reqId: msg.reqId, ok, ms: Math.round(performance.now() - started), pages, diagnostics, missingPackages: out.missingPackages });
      return;
    }
    case 'renderPages': {
      const pages = await engine().renderer.renderPages(msg.pages);
      send({ t: 'pages', reqId: msg.reqId, pages });
      return;
    }
    case 'exportPdf': {
      const pdf = await engine().compiler.exportPdf(msg.mainFile);
      // The bytes are transferred, so they must be a buffer of their own, not a view into a larger one.
      const bytes = pdf.byteOffset === 0 && pdf.byteLength === pdf.buffer.byteLength ? pdf.buffer : pdf.slice().buffer;
      send({ t: 'pdf', reqId: msg.reqId, bytes: bytes as ArrayBuffer }, [bytes as ArrayBuffer]);
      return;
    }
    case 'query': {
      const value = await engine().compiler.query(msg.mainFile, msg.selector, msg.field);
      send({ t: 'queryResult', reqId: msg.reqId, value });
      return;
    }
    case 'addPackage':
      engine().compiler.addPackage(msg.pkg);
      return;
  }
}

let queue: Promise<void> = Promise.resolve();
addEventListener('message', (e: MessageEvent<ToEngine>) => {
  const msg = e.data;
  queue = queue.then(() => handle(msg)).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    send({ t: 'error', reqId: 'reqId' in msg ? msg.reqId : undefined, message });
  });
});
