import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { FontPack } from '../../core/font-packs';
import { openMudrakDb } from '../../storage/db';
import { createFontStore } from '../../storage/fonts';
import { downloadPack } from './fonts';

// M3-T07: a pack is fetched from the site's font-packs/ folder, file by file with progress, checked
// against its size and stored; a download that fails leaves nothing of that pack behind.
const pack: FontPack = { id: 'cjk-sc', name: 'Test pack', files: [{ file: 'A.otf', bytes: 3 }, { file: 'B.otf', bytes: 2 }] };
const base = 'https://example.test/Mudrak/';
const store = async () => createFontStore(await openMudrakDb(`mudrak-dl-${Math.random()}`));

function serve(bodies: Record<string, Uint8Array | number>) {
  const requested: string[] = [];
  const fetchFn = (async (url: string) => {
    requested.push(url);
    const body = bodies[url.slice(`${base}font-packs/`.length)];
    if (typeof body === 'number') return new Response('nope', { status: body });
    if (!body) throw new TypeError('Failed to fetch');
    return new Response(body as Uint8Array<ArrayBuffer>);
  }) as typeof fetch;
  return { requested, fetchFn };
}

describe('downloadPack', () => {
  it('fetches each file under font-packs/, reports progress and stores the files', async () => {
    const packs = await store();
    const { requested, fetchFn } = serve({ 'A.otf': new Uint8Array([1, 2, 3]), 'B.otf': new Uint8Array([4, 5]) });
    const progress: [number, number][] = [];
    await downloadPack(pack, { fetch: fetchFn, packs, base, onProgress: (loaded, total) => progress.push([loaded, total]) });
    expect(requested).toEqual([`${base}font-packs/A.otf`, `${base}font-packs/B.otf`]);
    expect(progress.at(-1)).toEqual([5, 5]);
    expect((await packs.listPacks()).map(e => [e.id, e.size]).sort()).toEqual([['cjk-sc/A.otf', 3], ['cjk-sc/B.otf', 2]]);
  });

  it('a file of the wrong size fails and leaves nothing of the pack', async () => {
    const packs = await store();
    const { fetchFn } = serve({ 'A.otf': new Uint8Array([1, 2, 3]), 'B.otf': new Uint8Array([4]) });
    await expect(downloadPack(pack, { fetch: fetchFn, packs, base, onProgress: () => undefined })).rejects.toThrow('B.otf');
    expect(await packs.listPacks()).toEqual([]);
  });

  it('an HTTP error or no network fails and leaves nothing of the pack', async () => {
    const packs = await store();
    await packs.putPackFile('emoji', 'E.ttf', new Blob([new Uint8Array([1])]));
    const cases: Record<string, Uint8Array | number>[] = [{ 'A.otf': new Uint8Array([1, 2, 3]), 'B.otf': 404 }, { 'A.otf': new Uint8Array([1, 2, 3]) }];
    for (const bodies of cases) {
      const { fetchFn } = serve(bodies);
      await expect(downloadPack(pack, { fetch: fetchFn, packs, base, onProgress: () => undefined })).rejects.toThrow();
      expect((await packs.listPacks()).map(e => e.id)).toEqual(['emoji/E.ttf']);
    }
  });
});
