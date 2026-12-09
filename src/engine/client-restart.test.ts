import { describe, expect, it, vi } from 'vitest';
import { createEngineClient, EngineRestartedError, type CompileResult } from './client';
import type { FromEngine, ToEngine } from './protocol';

interface FakeWorker {
  posted: { msg: ToEngine; transfer: Transferable[] }[];
  onmessage: ((e: MessageEvent<FromEngine>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminated: boolean;
  postMessage(msg: ToEngine, transfer?: Transferable[]): void;
  terminate(): void;
  reply(msg: FromEngine): void;
}

function fakeWorker(): FakeWorker {
  const w: FakeWorker = {
    posted: [], onmessage: null, onerror: null, terminated: false,
    postMessage(msg, transfer = []) { w.posted.push({ msg, transfer }); },
    terminate() { w.terminated = true; },
    reply(msg) { w.onmessage?.({ data: msg } as MessageEvent<FromEngine>); },
  };
  return w;
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
type CompileModule = (url: string, onBytes: (loaded: number, total: number) => void) => Promise<WebAssembly.Module>;
const downloaded: CompileModule = async () => ({}) as WebAssembly.Module;
const reqIdOf = (worker: FakeWorker, t: ToEngine['t']) =>
  worker.posted.filter(p => p.msg.t === t).map(p => (p.msg as { reqId: number }).reqId);
const result = (n: number): CompileResult => ({ ok: true, ms: n, pages: [], diagnostics: [], missingPackages: [] });

// M3-T08 (spec §6.1 item 3, §6.5): a restart terminates the worker and starts a new one with the
// module compiled on the page, so it downloads and compiles nothing again. The same restart starts
// an engine whose download failed (M3-T02, offline), and then it downloads again.
describe('engine client restart', () => {
  function setupMany(compileModule: CompileModule = downloaded) {
    const workers: FakeWorker[] = [];
    const client = createEngineClient({
      compilerWasmUrl: 'https://example.test/c.wasm',
      rendererWasmUrl: 'https://example.test/r.wasm',
      fontManifestUrl: 'https://example.test/fonts/manifest.json',
      createWorker: () => {
        const w = fakeWorker();
        workers.push(w);
        return w as unknown as Worker;
      },
      compileModule,
    });
    return { workers, client };
  }

  it('starts a new worker with the same module and rejects pending requests', async () => {
    const module = {} as WebAssembly.Module;
    const compileModule = vi.fn<CompileModule>(async () => module);
    const { workers, client } = setupMany(compileModule);
    await flush();
    workers[0].reply({ t: 'ready', typstVersion: '0.15.1' });
    const pending = client.compile('main.typ');
    await flush();

    const restarted = client.restart();
    await expect(pending).rejects.toBeInstanceOf(EngineRestartedError);
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
    await flush();
    expect(workers[1].posted[0].msg).toMatchObject({ t: 'init', module });
    expect(compileModule).toHaveBeenCalledTimes(1);

    workers[1].reply({ t: 'ready', typstVersion: '0.15.1' });
    await expect(restarted).resolves.toBeUndefined();
    await expect(client.ready).resolves.toEqual({ typstVersion: '0.15.1' });
  });

  it('sends later requests to the new worker only, after its init', async () => {
    const { workers, client } = setupMany();
    await flush();
    workers[0].reply({ t: 'ready', typstVersion: '0.15.1' });
    client.updateFile({ path: 'a.typ', text: 'before' });
    void client.restart();
    client.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text: '= A' }] });
    const next = client.compile('main.typ');
    await flush();
    expect(workers[0].posted.map(p => p.msg.t)).toEqual(['init']);
    expect(workers[1].posted.map(p => p.msg.t)).toEqual(['init', 'openProject', 'compile']);
    workers[1].reply({ t: 'compiled', reqId: reqIdOf(workers[1], 'compile')[0], ...result(4) });
    expect((await next).ms).toBe(4);
  });

  it('ignores replies and crashes from the old worker', async () => {
    const { workers, client } = setupMany();
    await flush();
    workers[0].reply({ t: 'ready', typstVersion: '0.15.1' });
    void client.restart();
    workers[0].onerror?.({ message: 'old worker' } as ErrorEvent);
    workers[0].reply({ t: 'error', message: 'old error' });
    const next = client.compile('main.typ');
    await flush();
    workers[1].reply({ t: 'ready', typstVersion: '0.15.1' });
    workers[1].reply({ t: 'compiled', reqId: reqIdOf(workers[1], 'compile')[0], ...result(6) });
    expect((await next).ms).toBe(6);
  });

  it('downloads again when the first download failed', async () => {
    let fail = true;
    const compileModule = vi.fn<CompileModule>(async () => {
      if (fail) throw new Error('offline');
      return {} as WebAssembly.Module;
    });
    const { workers, client } = setupMany(compileModule);
    await expect(client.ready).rejects.toThrow('offline');
    fail = false;
    const restarted = client.restart();
    await flush();
    expect(compileModule).toHaveBeenCalledTimes(2);
    expect(workers[1].posted[0].msg).toMatchObject({ t: 'init' });
    workers[1].reply({ t: 'ready', typstVersion: '0.15.1' });
    await expect(restarted).resolves.toBeUndefined();
  });

  it('keeps progress listeners across a restart', async () => {
    let calls = 0;
    const { workers, client } = setupMany(async (_url, onBytes) => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      onBytes(9, 10);
      return {} as WebAssembly.Module;
    });
    const seen: number[] = [];
    client.onProgress(p => seen.push(p.loaded));
    await expect(client.ready).rejects.toThrow('offline');
    void client.restart().catch(() => undefined);
    await flush();
    workers[1].reply({ t: 'progress', phase: 'fonts', loaded: 1, total: 2 });
    expect(seen).toEqual([9, 1]);
  });

  it('a restart that fails to start rejects, and a closed client cannot restart', async () => {
    const { workers, client } = setupMany();
    await flush();
    const restarted = client.restart();
    await flush();
    workers[1].reply({ t: 'error', message: 'init failed' });
    await expect(restarted).rejects.toThrow('init failed');
    client.dispose();
    expect(workers[1].terminated).toBe(true);
    await expect(client.restart()).rejects.toThrow('closed');
  });
});
