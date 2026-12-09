import type { PackageScan } from '../core/tar';
import type { extractZip, ZipReply, ZipRequest } from './zip-core';

// The page's side of zip.worker.ts, like EngineClient: requests carry an id and replies resolve the
// matching promise. The worker starts on first use, and again after it stops.

export interface ZipClient {
  extract(bytes: ArrayBuffer): ReturnType<typeof extractZip> extends infer R ? Promise<R> : never;   // the buffer is transferred
  create(files: { path: string; bytes: Uint8Array }[]): Promise<Uint8Array>;
  scanPackage(tarGz: ArrayBuffer): Promise<PackageScan>;   // the buffer is transferred
  dispose(): void;
}

type Pending = { resolve(value: never): void; reject(err: Error): void };
type Body<T extends ZipRequest['t']> = Omit<Extract<ZipRequest, { t: T }>, 'id'>;

export function createZipClient(createWorker: () => Worker = () => new Worker(new URL('./zip.worker.ts', import.meta.url), { type: 'module' })): ZipClient {
  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<number, Pending>();

  const failAll = (err: Error) => {
    for (const request of pending.values()) request.reject(err);
    pending.clear();
  };
  const start = (): Worker => {
    if (worker) return worker;
    const started = createWorker();
    started.onmessage = (event: MessageEvent<ZipReply>) => {
      const reply = event.data;
      const request = pending.get(reply.id);
      pending.delete(reply.id);
      if (reply.t === 'error') request?.reject(new Error(reply.message));
      else request?.resolve((reply.t === 'extracted' ? reply.result : reply.t === 'scanned' ? reply.scan : reply.bytes) as never);
    };
    started.onerror = (event: ErrorEvent) => {
      worker = null;
      failAll(new Error(event.message || 'The zip worker stopped.'));
    };
    worker = started;
    return started;
  };
  const send = <T extends ZipRequest['t'], R>(body: Body<T>, transfer: Transferable[] = []) => new Promise<R>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve: resolve as (value: never) => void, reject });
    start().postMessage({ ...body, id }, transfer);
  });

  return {
    extract: (bytes => send<'extract', ReturnType<typeof extractZip>>({ t: 'extract', bytes }, [bytes])) as ZipClient['extract'],
    create: files => send<'create', Uint8Array>({ t: 'create', files }),
    scanPackage: tarGz => send<'scanPackage', PackageScan>({ t: 'scanPackage', bytes: tarGz }, [tarGz]),
    dispose() {
      worker?.terminate();
      worker = null;
      failAll(new Error('The zip worker was closed.'));
    },
  };
}
