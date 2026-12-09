import type { EngineClient } from './client';

// An engine client the page can replace: after a failed start (offline, engine not stored yet) the
// page asks for a new one, and everything holding this object keeps working.
export interface RestartableEngine extends EngineClient { restart(): void }

export function createRestartableEngine(make: () => EngineClient): RestartableEngine {
  const listeners = new Set<Parameters<EngineClient['onProgress']>[0]>();
  const forward: Parameters<EngineClient['onProgress']>[0] = p => { for (const cb of listeners) cb(p); };
  let current = make();
  let stop = current.onProgress(forward);
  return {
    get ready() { return current.ready; },
    onProgress(cb) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
    openProject: p => current.openProject(p),
    updateFile: f => current.updateFile(f),
    removeFile: path => current.removeFile(path),
    addPackage: pkg => current.addPackage(pkg),
    compile: main => current.compile(main),
    renderPages: pages => current.renderPages(pages),
    exportPdf: main => current.exportPdf(main),
    query: (main, selector, field) => current.query(main, selector, field),
    dispose: () => current.dispose(),
    restart() {
      stop();
      current.dispose();
      current = make();
      stop = current.onProgress(forward);
    },
  };
}
