import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from './constants';
import { decodeShare, encodeShare, readShareHash, ShareError, shareUrl } from './share';

const reasonOf = (promise: Promise<unknown>) => promise.then(() => 'resolved', (err: unknown) => (err instanceof ShareError ? err.reason : `other: ${String(err)}`));

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

afterEach(() => { vi.unstubAllGlobals(); });

describe('encodeShare and decodeShare', () => {
  it('round-trip a document', async () => {
    for (const text of ['= Hello', 'नमस्ते 😀']) expect(await decodeShare(await encodeShare(text))).toBe(text);
  });

  it('give a base64url payload without padding', async () => {
    expect(await encodeShare('= Hello\n' + 'x'.repeat(100))).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('rejects oversized share payloads', async () => {
    expect(await reasonOf(decodeShare('a'.repeat(LIMITS.shareMaxChars + 1)))).toBe('too-long');
    // Short, but it inflates to 2 MiB: decoding stops once it passes the limit.
    const bomb = base64url(await deflate(new TextEncoder().encode('a'.repeat(2 * 1024 * 1024))));
    expect(bomb.length).toBeLessThan(LIMITS.shareMaxChars);
    let delivered = 0;
    const Real = globalThis.DecompressionStream;
    class Counting {
      readonly writable: WritableStream<BufferSource>;
      readonly readable: ReadableStream<Uint8Array>;
      constructor(format: CompressionFormat) {
        const inner = new Real(format);
        this.writable = inner.writable;
        this.readable = inner.readable.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) { delivered += chunk.byteLength; out.enqueue(chunk); },
        }));
      }
    }
    vi.stubGlobal('DecompressionStream', Counting);
    expect(await reasonOf(decodeShare(bomb))).toBe('too-large');
    expect(delivered).toBeGreaterThan(LIMITS.shareMaxBytes);
    expect(delivered).toBeLessThan(2 * 1024 * 1024);
  });

  it('rejects a payload that is not base64url, not deflate or not UTF-8', async () => {
    expect(await reasonOf(decodeShare('!!!'))).toBe('invalid');
    expect(await reasonOf(decodeShare(''))).toBe('invalid');
    expect(await reasonOf(decodeShare(base64url(new Uint8Array([0xff, 0xff, 0xff]))))).toBe('invalid');
    expect(await reasonOf(decodeShare(base64url(await deflate(new Uint8Array([0xc3, 0x28])))))).toBe('invalid');
  });
});

describe('share links', () => {
  it('read the payload from the hash', () => {
    expect(readShareHash('#share=abc')).toBe('abc');
    expect(readShareHash('#other')).toBeNull();
    expect(readShareHash('')).toBeNull();
  });

  it('put the payload after the page URL, replacing its hash', () => {
    expect(shareUrl('https://ucorz.github.io/Mudrak/#x', 'abc')).toBe('https://ucorz.github.io/Mudrak/#share=abc');
    expect(shareUrl('https://ucorz.github.io/Mudrak/?e2e=1', 'abc')).toBe('https://ucorz.github.io/Mudrak/?e2e=1#share=abc');
  });
});
