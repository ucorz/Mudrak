import { LIMITS } from './constants';

// Share links for single-file documents (spec §9.4, §12.4, M4-T08): the source, deflate-raw
// compressed and base64url-encoded, after `#share=`. A link is hostile input: its length is checked
// before anything is decoded, inflation stops once it passes LIMITS.shareMaxBytes, and the text must
// be valid UTF-8.

export class ShareError extends Error {
  constructor(readonly reason: 'too-long' | 'too-large' | 'invalid') {
    super(`Share link: ${reason}`);
    this.name = 'ShareError';
  }
}

const PREFIX = '#share=';
const BASE64URL = /^[A-Za-z0-9_-]+$/;

function toBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(payload: string): Uint8Array {
  if (!BASE64URL.test(payload) || payload.length % 4 === 1) throw new ShareError('invalid');
  const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payload.length % 4)) % 4));
  return Uint8Array.from(binary, ch => ch.charCodeAt(0));
}

export async function encodeShare(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return toBase64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function decodeShare(payload: string): Promise<string> {
  if (payload.length > LIMITS.shareMaxChars) throw new ShareError('too-long');
  const compressed = fromBase64url(payload);
  const reader = new Blob([compressed as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > LIMITS.shareMaxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new ShareError('too-large');
      }
      chunks.push(value);
    }
  } catch (err) {
    throw err instanceof ShareError ? err : new ShareError('invalid');
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ShareError('invalid');
  }
}

export function readShareHash(hash: string): string | null {
  return hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : null;
}

export function shareUrl(pageUrl: string, payload: string): string {
  const url = new URL(pageUrl);
  url.hash = '';
  return `${url.href.replace(/#$/, '')}${PREFIX}${payload}`;
}
