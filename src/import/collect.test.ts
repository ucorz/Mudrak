import { describe, expect, it } from 'vitest';
import { LIMITS } from '../core/constants';
import { collectFromDataTransfer, collectFromFiles, collectFromZip, collectFromZipFile } from './collect';
import type { ZipClient } from './zip-client';
import { answerZipRequest, createZip } from './zip-core';

// Spec §7.2 step 1: entries are collected as { path, size, read() } without reading any content.
const text = (s: string) => new TextEncoder().encode(s);
const file = (name: string, content: string, relative = '') => {
  const f = new File([content], name);
  if (relative) Object.defineProperty(f, 'webkitRelativePath', { value: relative });
  return f;
};
const decode = async (e: { read(): Promise<Uint8Array> }) => new TextDecoder().decode(await e.read());

// Directory entries as browsers give them on a drop: readEntries hands out a batch at a time.
function fileEntry(fullPath: string, content: string) {
  return { isFile: true, isDirectory: false, name: fullPath.split('/').pop(), fullPath, file: (ok: (f: File) => void) => ok(file(fullPath.split('/').pop() ?? '', content)) };
}
function dirEntry(fullPath: string, batches: unknown[][]) {
  return {
    isFile: false, isDirectory: true, name: fullPath.split('/').pop(), fullPath,
    createReader: () => { let i = 0; return { readEntries: (ok: (e: unknown[]) => void) => ok(batches[i++] ?? []) }; },
  };
}
// A DataTransfer that, like a real one, stops answering once the drop handler has returned.
function dataTransfer(items: { entry: unknown; file?: File }[]): DataTransfer {
  let expired = false;
  setTimeout(() => { expired = true; });
  const list = items.map(item => ({
    kind: 'file',
    webkitGetAsEntry: () => (expired ? null : item.entry),
    getAsFile: () => (expired ? null : item.file ?? null),
  }));
  return { items: Object.assign(list, { length: list.length }) } as unknown as DataTransfer;
}

describe('collectFromFiles', () => {
  it('uses webkitRelativePath when present, and reads nothing until asked', async () => {
    const entries = collectFromFiles([file('a.typ', '= A', 'Thesis/a.typ'), file('b.png', 'xy')]);
    expect(entries.map(e => [e.path, e.size])).toEqual([['Thesis/a.typ', 3], ['b.png', 2]]);
    expect(await decode(entries[0])).toBe('= A');
  });
});

describe('collectFromZip', () => {
  it('lists the extracted files and passes the verdict on', async () => {
    const client: ZipClient = {
      extract: (async (bytes: ArrayBuffer) => {
        const { reply } = answerZipRequest({ id: 1, t: 'extract', bytes });
        if (reply.t !== 'extracted') throw new Error('unexpected reply');
        return reply.result;
      }) as ZipClient['extract'],
      create: async () => new Uint8Array(),
      scanPackage: async () => ({ imports: [], unpackedBytes: 0, unsafe: [] }),
      dispose: () => undefined,
    };
    const zip = createZip([{ path: 'p/main.typ', bytes: text('= Hi') }, { path: 'p/img/x.svg', bytes: text('<svg/>') }]);
    const { entries, verdict } = await collectFromZip(zip.buffer.slice(0) as ArrayBuffer, client);
    expect(verdict).toEqual({ ok: true });
    expect(entries.map(e => [e.path, e.size]).sort()).toEqual([['p/img/x.svg', 6], ['p/main.typ', 4]]);
    expect(await decode(entries.find(e => e.path === 'p/main.typ') ?? entries[0])).toBe('= Hi');
  });
});

describe('collectFromDataTransfer', () => {
  it('walks dropped folders, asking each reader until it returns nothing', async () => {
    const root = dirEntry('/Thesis', [
      [fileEntry('/Thesis/main.typ', '= T'), dirEntry('/Thesis/ch', [[fileEntry('/Thesis/ch/a.typ', 'A')]])],
      [fileEntry('/Thesis/refs.bib', '@x')],
    ]);
    const entries = await collectFromDataTransfer(dataTransfer([{ entry: root }, { entry: fileEntry('/loose.typ', 'L') }]));
    expect(entries.map(e => e.path).sort()).toEqual(['Thesis/ch/a.typ', 'Thesis/main.typ', 'Thesis/refs.bib', 'loose.typ']);
    expect(await decode(entries.find(e => e.path === 'Thesis/ch/a.typ') ?? entries[0])).toBe('A');
  });

  // WebKit gives a file made in script an entry whose file() fails with NotFoundError ("Path does
  // not exist"); a dropped file is read through getAsFile() instead.
  it('reads a dropped file through getAsFile, not its entry', async () => {
    const broken = { ...fileEntry('/dropped.typ', ''), file: (_ok: unknown, fail: (e: Error) => void) => fail(new Error('Path does not exist')) };
    const entries = await collectFromDataTransfer(dataTransfer([{ entry: broken, file: file('dropped.typ', '= D') }]));
    expect(entries.map(e => [e.path, e.size])).toEqual([['dropped.typ', 3]]);
    expect(await decode(entries[0])).toBe('= D');
  });

  it('falls back to the plain file when an item has no entry', async () => {
    const entries = await collectFromDataTransfer(dataTransfer([{ entry: null, file: file('pasted.png', 'png') }]));
    expect(entries.map(e => [e.path, e.size])).toEqual([['pasted.png', 3]]);
  });
});

// Review M2-R: a zip larger than everything an import may hold is turned down before it is read, so
// a 2 GB file is never loaded into memory.
describe('collectFromZipFile', () => {
  it('turns down a zip larger than the import limit without reading it', async () => {
    const huge = { size: LIMITS.zipMaxTotalBytes + 1, arrayBuffer: () => Promise.reject(new Error('must not read')) };
    const client = { extract: () => Promise.reject(new Error('must not extract')) } as unknown as ZipClient;
    const { entries, verdict } = await collectFromZipFile(huge, client);
    expect(entries).toEqual([]);
    expect(verdict).toMatchObject({ ok: false, reason: 'too-large' });
  });
});
