import type { Diagnostic, PageSize } from '../core/types';
import type { EngineFile, EngineProgress, FromEngine, PackageBlob, RenderedPage, ToEngine } from './protocol';

// The page's side of the engine. typst.ts itself runs only in engine.worker.ts (spec §6.1); this
// module compiles the compiler WASM on the page (so a restart can reuse it), posts it to the worker,
// and turns the worker's replies back into promises by reqId. restart() replaces the worker: the
// watchdog's way to stop a runaway compile (spec §6.5), and the way to start an engine whose download
// failed offline (M3-T02).

export interface CompileResult { ok: boolean; ms: number; pages: PageSize[]; diagnostics: Diagnostic[]; missingPackages: string[] }
export interface EngineClientOptions {
  compilerWasmUrl: string; rendererWasmUrl: string; fontManifestUrl: string;
  createWorker?: () => Worker;                       // tests inject a fake
  compileModule?: (url: string, onBytes: (loaded: number, total: number) => void) => Promise<WebAssembly.Module>;
}
export interface EngineClient {
  readonly ready: Promise<{ typstVersion: string }>;
  onProgress(cb: (p: EngineProgress) => void): () => void;
  openProject(p: { mainFile: string; files: EngineFile[]; packages?: PackageBlob[]; fonts?: ArrayBuffer[]; fontKey?: string }): void;   // defaults: [], [], ''
  updateFile(file: EngineFile): void;
  removeFile(path: string): void;
  addPackage(pkg: PackageBlob): void;   // transfers pkg.tarGz
  compile(mainFile: string): Promise<CompileResult>;
  renderPages(pages: number[]): Promise<RenderedPage[]>;
  exportPdf(mainFile: string): Promise<Uint8Array>;
  query(mainFile: string, selector: string, field?: string): Promise<unknown>;
  restart(): Promise<void>;   // terminates the worker, starts a new one with the cached module; pending requests reject with EngineRestartedError
  dispose(): void;
}

// Downloads and compiles the module while counting bytes for the progress bar. With a
// content-encoding the length header is the compressed size, which the decoded count would pass,
// so the total is reported as 0 (unknown) then.
async function compileWithProgress(url: string, onBytes: (loaded: number, total: number) => void): Promise<WebAssembly.Module> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Engine download failed (HTTP ${res.status}).`);
  const total = res.headers.has('content-encoding') ? 0 : Number(res.headers.get('content-length') ?? 0);
  let loaded = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      loaded += chunk.byteLength;
      onBytes(loaded, total);
      controller.enqueue(chunk);
    },
  });
  // compileStreaming needs the original content-type (application/wasm), so the headers are kept.
  return WebAssembly.compileStreaming(new Response(res.body.pipeThrough(counter), { headers: res.headers }));
}

const toError = (err: unknown) => (err instanceof Error ? err : new Error(String(err)));

// Pending requests fail with this when the engine is restarted (the watchdog, spec §6.5).
export class EngineRestartedError extends Error {
  constructor() {
    super('The engine was restarted.');
    this.name = 'EngineRestartedError';
  }
}

export function createEngineClient(opts: EngineClientOptions): EngineClient {
  const makeWorker = opts.createWorker ?? (() => new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }));
  const compileModule = opts.compileModule ?? compileWithProgress;
  const listeners = new Set<(p: EngineProgress) => void>();
  const pending = new Map<number, { resolve(value: unknown): void; reject(err: Error): void }>();
  let nextId = 1;
  let disposed = false;
  // The latest progress is replayed to new subscribers, so a progress bar mounted late still shows it.
  let lastProgress: EngineProgress | null = null;
  const emit = (p: EngineProgress) => {
    lastProgress = p;
    for (const cb of listeners) cb(p);
  };
  // The compiled module, kept so a restart posts it again instead of downloading and compiling 30 MB
  // (spec §6.1 item 3). A failed download isn't kept, so the next start downloads again.
  let compiled: Promise<WebAssembly.Module> | null = null;
  const loadModule = () => (compiled ??= compileModule(opts.compilerWasmUrl, (loaded, total) => emit({ phase: 'engine', loaded, total })).catch((err: unknown) => {
    compiled = null;
    throw err;
  }));

  const settle = (reqId: number, value: unknown) => {
    pending.get(reqId)?.resolve(value);
    pending.delete(reqId);
  };
  const fail = (reqId: number, err: Error) => {
    pending.get(reqId)?.reject(err);
    pending.delete(reqId);
  };
  const failPending = (err: Error) => {
    for (const id of pending.keys()) fail(id, err);
  };

  // Everything below belongs to the current worker; a restart starts it all again.
  let worker: Worker;
  let started: Promise<void>;
  let settleReady: { resolve(v: { typstVersion: string }): void; reject(err: Error): void } | null = null;
  let isReady = false;
  let ready: Promise<{ typstVersion: string }>;
  // After a failed download, a failed init or a crashed worker nothing will ever answer, so every
  // request from then on is rejected at once instead of waiting forever.
  let fatal: Error | null = null;
  const die = (err: Error) => {
    fatal ??= err;
    failPending(err);
    settleReady?.reject(err);
  };
  // openProject, updateFile and removeFile get no reply. If one fails, the project in the engine is
  // incomplete: the requests already sent after it are rejected, or else the next request is.
  let carried: Error | null = null;
  const failUnanswered = (err: Error) => {
    if (pending.size > 0) failPending(err);
    else carried = err;
  };

  const onMessage = (msg: FromEngine) => {
    switch (msg.t) {
      case 'ready':
        isReady = true;
        settleReady?.resolve({ typstVersion: msg.typstVersion });
        break;
      case 'progress': emit({ phase: msg.phase, loaded: msg.loaded, total: msg.total }); break;
      case 'compiled': {
        const { ok, ms, pages, diagnostics, missingPackages } = msg;
        settle(msg.reqId, { ok, ms, pages, diagnostics, missingPackages } satisfies CompileResult);
        break;
      }
      case 'pages': settle(msg.reqId, msg.pages); break;
      case 'pdf': settle(msg.reqId, msg.bytes); break;
      case 'queryResult': settle(msg.reqId, msg.value); break;
      case 'error':
        if (msg.reqId !== undefined) fail(msg.reqId, new Error(msg.message));
        else if (isReady) failUnanswered(new Error(msg.message));
        else die(new Error(msg.message));
        break;
    }
  };

  // A new worker gets init first, so it always sees it before anything else. A terminated worker's
  // late messages are ignored.
  const start = () => {
    const w = makeWorker();
    worker = w;
    isReady = false;
    fatal = null;
    carried = null;
    ready = new Promise((resolve, reject) => { settleReady = { resolve, reject }; });
    // Callers that never await `ready` shouldn't see an unhandled rejection; callers that do still get it.
    ready.catch(() => undefined);
    w.onmessage = (e: MessageEvent<FromEngine>) => { if (w === worker) onMessage(e.data); };
    w.onerror = (e: ErrorEvent) => { if (w === worker) die(new Error(e.message || 'The engine worker stopped.')); };
    started = (async () => {
      const module = await loadModule();
      if (disposed || w !== worker) return;
      w.postMessage({ t: 'init', module, rendererUrl: opts.rendererWasmUrl, fontManifestUrl: opts.fontManifestUrl } satisfies ToEngine);
    })();
    started.catch(err => { if (w === worker) die(toError(err)); });
  };
  start();

  const post = (w: Worker, msg: ToEngine, transfer: Transferable[]) => {
    if (disposed || fatal || w !== worker) return;
    try {
      w.postMessage(msg, transfer);
    } catch (err) {
      if ('reqId' in msg) fail(msg.reqId, toError(err));
      else failUnanswered(toError(err));
    }
  };
  // A message waits for its worker's init; if that worker is replaced first, the message is dropped
  // (its request has already failed, and the page opens the project in the new engine).
  const send = (msg: ToEngine, transfer: Transferable[] = []) => {
    const w = worker;
    started.then(() => post(w, msg, transfer), () => undefined);
  };
  const request = <T>(build: (reqId: number) => ToEngine): Promise<T> => {
    if (disposed) return Promise.reject(new Error('The engine was closed.'));
    const failure = fatal ?? carried;
    if (failure) {
      carried = null;
      return Promise.reject(failure);
    }
    const reqId = nextId++;
    const result = new Promise<T>((resolve, reject) => {
      pending.set(reqId, { resolve: v => resolve(v as T), reject });
    });
    send(build(reqId));
    return result;
  };
  // A buffer listed twice makes postMessage throw, so the list is de-duplicated.
  const transferOf = (buffers: (ArrayBuffer | undefined)[]) => [...new Set(buffers.filter((b): b is ArrayBuffer => b !== undefined))];

  return {
    get ready() { return ready; },
    onProgress(cb) {
      listeners.add(cb);
      if (lastProgress) cb(lastProgress);
      return () => { listeners.delete(cb); };
    },
    openProject({ mainFile, files, packages = [], fonts = [], fontKey = '' }) {
      const transfer = transferOf([...files.map(f => f.bytes), ...packages.map(p => p.tarGz), ...fonts]);
      send({ t: 'openProject', mainFile, files, packages, fonts, fontKey }, transfer);
    },
    updateFile(file) {
      send({ t: 'updateFile', file }, transferOf([file.bytes]));
    },
    removeFile(path) {
      send({ t: 'removeFile', path });
    },
    addPackage(pkg) {
      send({ t: 'addPackage', pkg }, transferOf([pkg.tarGz]));
    },
    compile(mainFile) {
      return request<CompileResult>(reqId => ({ t: 'compile', reqId, mainFile }));
    },
    renderPages(pages) {
      return request<RenderedPage[]>(reqId => ({ t: 'renderPages', reqId, pages }));
    },
    async exportPdf(mainFile) {
      return new Uint8Array(await request<ArrayBuffer>(reqId => ({ t: 'exportPdf', reqId, mainFile })));
    },
    query(mainFile, selector, field) {
      return request<unknown>(reqId => ({ t: 'query', reqId, mainFile, selector, field }));
    },
    restart() {
      if (disposed) return Promise.reject(new Error('The engine was closed.'));
      worker.terminate();
      failPending(new EngineRestartedError());
      // Anyone still waiting for the old worker to be ready hears about the new one instead.
      const waiting = settleReady;
      lastProgress = null;
      start();
      ready.then(v => waiting?.resolve(v), (err: Error) => waiting?.reject(err));
      return ready.then(() => undefined);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      worker.terminate();
      const closed = new Error('The engine was closed.');
      failPending(closed);
      settleReady?.reject(closed);
    },
  };
}
