import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createZipClient } from './zip-client';
import { answerZipRequest, createZip, type ZipRequest } from './zip-core';

// A stand-in for zip.worker.ts that answers with the same code, so the client's routing is tested
// without a browser.
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: { message: ZipRequest; transfer: Transferable[] }[] = [];
  terminated = false;
  postMessage(message: ZipRequest, transfer: Transferable[] = []) {
    this.sent.push({ message, transfer });
  }
  terminate() {
    this.terminated = true;
  }
  answer(index = this.sent.length - 1) {
    const { reply } = answerZipRequest(this.sent[index].message);
    this.onmessage?.({ data: reply } as MessageEvent);
  }
}

const text = (s: string) => new TextEncoder().encode(s);

describe('createZipClient', () => {
  it('starts its worker only when first used', () => {
    let started = 0;
    const client = createZipClient(() => { started += 1; return new FakeWorker() as unknown as Worker; });
    expect(started).toBe(0);
    void client.create([]);
    void client.create([]);
    expect(started).toBe(1);
  });

  it('routes replies by request id, transferring the archive to the worker', async () => {
    const worker = new FakeWorker();
    const client = createZipClient(() => worker as unknown as Worker);
    const zip = createZip([{ path: 'a.typ', bytes: text('a') }]);
    const buffer = zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer;
    const extracting = client.extract(buffer);
    const creating = client.create([{ path: 'b.typ', bytes: text('b') }]);
    expect(worker.sent[0].transfer).toEqual([buffer]);
    worker.answer(1);
    worker.answer(0);
    expect((await extracting).files.map(f => f.path)).toEqual(['a.typ']);
    expect([...(await creating).subarray(0, 2)]).toEqual([0x50, 0x4b]);
  });

  it('rejects a request the worker could not do', async () => {
    const worker = new FakeWorker();
    const client = createZipClient(() => worker as unknown as Worker);
    const extracting = client.extract(new Uint8Array([1, 2, 3]).buffer);
    worker.answer();
    await expect(extracting).rejects.toThrow();
  });

  it('rejects pending requests when the worker stops or is disposed, and starts a new one after', async () => {
    const workers: FakeWorker[] = [];
    const client = createZipClient(() => { workers.push(new FakeWorker()); return workers[workers.length - 1] as unknown as Worker; });
    const first = client.create([]);
    workers[0].onerror?.({ message: 'boom' } as ErrorEvent);
    await expect(first).rejects.toThrow('boom');
    const second = client.create([]);
    expect(workers).toHaveLength(2);
    client.dispose();
    await expect(second).rejects.toThrow();
    expect(workers[1].terminated).toBe(true);
  });

  it('scans a package tarball in the worker, transferring the buffer', async () => {
    const worker = new FakeWorker();
    const client = createZipClient(() => worker as unknown as Worker);
    const file = readFileSync('tests/fixtures/packages/preview-hello-0.1.0.tar.gz');
    const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    const scanning = client.scanPackage(buffer);
    expect(worker.sent[0].transfer).toEqual([buffer]);
    worker.answer();
    expect(await scanning).toEqual({ imports: [], unpackedBytes: 138 + 35, unsafe: [] });
  });
});
