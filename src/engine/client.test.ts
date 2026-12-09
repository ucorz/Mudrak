import { describe, expect, it } from 'vitest';
import { createEngineClient, type CompileResult } from './client';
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
const downloaded: CompileModule = async (_url, onBytes) => {
  onBytes(5, 10);
  return {} as WebAssembly.Module;
};

function setup(compileModule: CompileModule = downloaded) {
  const worker = fakeWorker();
  const client = createEngineClient({
    compilerWasmUrl: 'https://example.test/c.wasm',
    rendererWasmUrl: 'https://example.test/r.wasm',
    fontManifestUrl: 'https://example.test/fonts/manifest.json',
    createWorker: () => worker as unknown as Worker,
    compileModule,
  });
  return { worker, client };
}

const reqIdOf = (worker: FakeWorker, t: ToEngine['t']) =>
  worker.posted.filter(p => p.msg.t === t).map(p => (p.msg as { reqId: number }).reqId);

const result = (n: number): CompileResult => ({
  ok: true, ms: n, pages: [{ width: 595, height: 842 }], diagnostics: [], missingPackages: [],
});

describe('engine client', () => {
  it('posts init first, with the URLs and the compiled module', async () => {
    const { worker, client } = setup();
    client.compile('main.typ').catch(() => {});
    await flush();
    expect(worker.posted[0].msg).toMatchObject({
      t: 'init', rendererUrl: 'https://example.test/r.wasm', fontManifestUrl: 'https://example.test/fonts/manifest.json',
    });
    expect(worker.posted[1].msg).toMatchObject({ t: 'compile', mainFile: 'main.typ' });
  });

  it('routes replies by reqId', async () => {
    const { worker, client } = setup();
    const first = client.compile('a.typ');
    const second = client.compile('b.typ');
    await flush();
    const ids = worker.posted.filter(p => p.msg.t === 'compile').map(p => (p.msg as { reqId: number }).reqId);
    expect(ids).toHaveLength(2);
    worker.reply({ t: 'compiled', reqId: ids[1], ...result(2) });
    worker.reply({ t: 'compiled', reqId: ids[0], ...result(1) });
    expect((await first).ms).toBe(1);
    expect((await second).ms).toBe(2);
  });

  it('rejects the matching request on an error reply', async () => {
    const { worker, client } = setup();
    const q = client.query('main.typ', '<v>', 'value');
    await flush();
    const id = (worker.posted[1].msg as { reqId: number }).reqId;
    worker.reply({ t: 'error', reqId: id, message: 'bad selector' });
    await expect(q).rejects.toThrow('bad selector');
  });

  it('renderPages asks for the pages and returns their SVG', async () => {
    const { worker, client } = setup();
    const pages = client.renderPages([2, 3]);
    await flush();
    expect(worker.posted.find(p => p.msg.t === 'renderPages')?.msg).toMatchObject({ t: 'renderPages', pages: [2, 3] });
    const [reqId] = reqIdOf(worker, 'renderPages');
    worker.reply({ t: 'pages', reqId, pages: [{ index: 2, svg: '<svg/>' }, { index: 3, svg: '<svg></svg>' }] });
    await expect(pages).resolves.toEqual([{ index: 2, svg: '<svg/>' }, { index: 3, svg: '<svg></svg>' }]);
  });

  it('exportPdf returns the transferred bytes', async () => {
    const { worker, client } = setup();
    const pdf = client.exportPdf('main.typ');
    await flush();
    expect(worker.posted.find(p => p.msg.t === 'exportPdf')?.msg).toMatchObject({ t: 'exportPdf', mainFile: 'main.typ' });
    const [reqId] = reqIdOf(worker, 'exportPdf');
    worker.reply({ t: 'pdf', reqId, bytes: new TextEncoder().encode('%PDF-1.7').buffer });
    const bytes = await pdf;
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.7');
  });

  it('ready resolves with typstVersion', async () => {
    const { worker, client } = setup();
    worker.reply({ t: 'ready', typstVersion: '0.15.1' });
    await expect(client.ready).resolves.toEqual({ typstVersion: '0.15.1' });
  });

  it('ready rejects when the worker reports an error before it is ready', async () => {
    const { worker, client } = setup();
    worker.reply({ t: 'error', message: 'init failed' });
    await expect(client.ready).rejects.toThrow('init failed');
  });

  it('progress events reach subscribers, and unsubscribe stops them', async () => {
    const { worker, client } = setup();
    const seen: string[] = [];
    const off = client.onProgress(p => seen.push(`${p.phase}:${p.loaded}/${p.total}`));
    await flush();
    worker.reply({ t: 'progress', phase: 'fonts', loaded: 1, total: 17 });
    off();
    worker.reply({ t: 'progress', phase: 'fonts', loaded: 2, total: 17 });
    expect(seen).toEqual(['engine:5/10', 'fonts:1/17']);
  });

  it('openProject transfers ArrayBuffers', async () => {
    const { worker, client } = setup();
    const image = new ArrayBuffer(8);
    const tar = new ArrayBuffer(4);
    const font = new ArrayBuffer(2);
    client.openProject({
      mainFile: 'main.typ',
      files: [{ path: 'main.typ', text: '= Hi' }, { path: 'img/a.png', bytes: image }],
      packages: [{ spec: 'preview/x/0.1.0', tarGz: tar }],
      fonts: [font],
    });
    await flush();
    const open = worker.posted.find(p => p.msg.t === 'openProject');
    expect(open?.msg).toMatchObject({ t: 'openProject', mainFile: 'main.typ', fontKey: '' });
    expect(open?.transfer).toEqual([image, tar, font]);
  });

  it('addPackage posts the package and transfers its tarball', async () => {
    const { worker, client } = setup();
    const tarGz = new ArrayBuffer(4);
    client.addPackage({ spec: 'preview/hello/0.1.0', tarGz });
    await flush();
    const added = worker.posted.find(p => p.msg.t === 'addPackage');
    expect(added?.msg).toEqual({ t: 'addPackage', pkg: { spec: 'preview/hello/0.1.0', tarGz } });
    expect(added?.transfer).toEqual([tarGz]);
  });

  it('openProject defaults packages, fonts and fontKey', async () => {
    const { worker, client } = setup();
    client.openProject({ mainFile: 'main.typ', files: [] });
    await flush();
    expect(worker.posted[1].msg).toEqual({ t: 'openProject', mainFile: 'main.typ', files: [], packages: [], fonts: [], fontKey: '' });
    expect(worker.posted[1].transfer).toEqual([]);
  });

  it('dispose terminates the worker and rejects pending requests', async () => {
    const { worker, client } = setup();
    const c = client.compile('main.typ');
    await flush();
    client.dispose();
    expect(worker.terminated).toBe(true);
    await expect(c).rejects.toThrow();
  });
});

describe('engine client failures', () => {
  it('a worker crash fails pending requests, and later ones at once', async () => {
    const { worker, client } = setup();
    const pending = client.compile('main.typ');
    await flush();
    worker.onerror?.({ message: 'chunk failed to load' } as ErrorEvent);
    await expect(pending).rejects.toThrow('chunk failed to load');
    const posted = worker.posted.length;
    await expect(client.compile('main.typ')).rejects.toThrow('chunk failed to load');
    await flush();
    expect(worker.posted).toHaveLength(posted);
  });

  it('a failed engine download rejects ready and every request', async () => {
    const { worker, client } = setup(async () => { throw new Error('offline'); });
    const pending = client.compile('main.typ');
    await expect(client.ready).rejects.toThrow('offline');
    await expect(pending).rejects.toThrow('offline');
    await expect(client.query('main.typ', '<v>')).rejects.toThrow('offline');
    expect(worker.posted).toEqual([]);
  });

  it('an init error fails later requests at once', async () => {
    const { worker, client } = setup();
    await flush();
    worker.reply({ t: 'error', message: 'fonts missing' });
    await expect(client.ready).rejects.toThrow('fonts missing');
    await expect(client.compile('main.typ')).rejects.toThrow('fonts missing');
    await flush();
    expect(reqIdOf(worker, 'compile')).toEqual([]);
  });

  it('dispose before the download ends posts nothing', async () => {
    let finish: (m: WebAssembly.Module) => void = () => {};
    const { worker, client } = setup(() => new Promise(resolve => { finish = resolve; }));
    client.openProject({ mainFile: 'main.typ', files: [] });
    client.dispose();
    finish({} as WebAssembly.Module);
    await flush();
    expect(worker.posted).toEqual([]);
    await expect(client.compile('main.typ')).rejects.toThrow('closed');
  });

  it('a request that cannot be posted fails', async () => {
    const { worker, client } = setup();
    await flush();
    worker.postMessage = () => { throw new Error('DataCloneError'); };
    await expect(client.compile('main.typ')).rejects.toThrow('DataCloneError');
  });

  it('a failed message without a reply fails the next request', async () => {
    const { worker, client } = setup();
    await flush();
    worker.reply({ t: 'ready', typstVersion: '0.15.1' });
    const post = worker.postMessage;
    worker.postMessage = () => { throw new Error('DataCloneError'); };
    client.updateFile({ path: 'a.png', bytes: new ArrayBuffer(1) });
    await flush();
    worker.postMessage = post;
    await expect(client.compile('main.typ')).rejects.toThrow('DataCloneError');
    const next = client.compile('main.typ');
    await flush();
    worker.reply({ t: 'compiled', reqId: reqIdOf(worker, 'compile')[0], ...result(3) });
    expect((await next).ms).toBe(3);
  });

  it('an error without reqId after ready fails the pending requests', async () => {
    const { worker, client } = setup();
    await flush();
    worker.reply({ t: 'ready', typstVersion: '0.15.1' });
    const pending = client.compile('main.typ');
    await flush();
    worker.reply({ t: 'error', message: 'update failed' });
    await expect(pending).rejects.toThrow('update failed');
  });
});
