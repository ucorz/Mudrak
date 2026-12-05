import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontLoader } from './fonts';

const manifestUrl = 'https://example.test/Mudrak/fonts/manifest.json';
const manifest = {
  version: 1,
  lazy: true,
  fonts: [
    { file: 'A.otf', info: { info: [{ family: 'A' }], conditions: [] } },
    { file: 'B.otf', info: { info: [{ family: 'B' }], conditions: [] } },
  ],
};

function stubFetch(probe: (url: string, init?: RequestInit) => Promise<Response>) {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    if (url === manifestUrl) return new Response(JSON.stringify(manifest));
    return probe(url, init);
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('font loader', () => {
  it('checks the first lazy font with a GET, which the service worker can answer offline', async () => {
    const calls = stubFetch(async () => new Response(new Uint8Array(4)));
    await expect(fontLoader(manifestUrl, () => {})).resolves.toBeTypeOf('function');
    expect(calls).toEqual([
      { url: manifestUrl, method: 'GET' },
      { url: 'https://example.test/Mudrak/fonts/A.otf', method: 'GET' },
    ]);
  });

  it('fails when the first font is not found, so a wrong base path is loud', async () => {
    stubFetch(async () => new Response('missing', { status: 404 }));
    await expect(fontLoader(manifestUrl, () => {})).rejects.toThrow('Fonts not found at https://example.test/Mudrak/fonts/A.otf (HTTP 404).');
  });

  it('does not fail on a network error, which says nothing about the path', async () => {
    stubFetch(async () => { throw new TypeError('Failed to fetch'); });
    await expect(fontLoader(manifestUrl, () => {})).resolves.toBeTypeOf('function');
  });
});
