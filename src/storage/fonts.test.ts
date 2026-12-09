import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openMudrakDb } from './db';
import { createFontStore } from './fonts';

let n = 0;
const freshDb = () => openMudrakDb(`mudrak-fonts-${(n += 1)}-${Math.random()}`);
const blob = (...bytes: number[]) => new Blob([new Uint8Array(bytes)]);
const readBlob = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];

describe('font store', () => {
  it('putPackFile then listPacks returns the entry with projectId null', async () => {
    const fonts = createFontStore(await freshDb());
    const put = await fonts.putPackFile('emoji', 'NotoColorEmoji.ttf', blob(1, 2, 3));
    expect(put).toMatchObject({ id: 'emoji/NotoColorEmoji.ttf', projectId: null, fileName: 'NotoColorEmoji.ttf', size: 3 });
    const listed = await fonts.listPacks();
    expect(listed.map(({ id, projectId, fileName, size }) => ({ id, projectId, fileName, size }))).toEqual([
      { id: 'emoji/NotoColorEmoji.ttf', projectId: null, fileName: 'NotoColorEmoji.ttf', size: 3 },
    ]);
    expect(await readBlob(listed[0].blob)).toEqual([1, 2, 3]);
  });

  it("removePack('emoji') removes only that pack's files", async () => {
    const fonts = createFontStore(await freshDb());
    await fonts.putPackFile('emoji', 'NotoColorEmoji.ttf', blob(1));
    await fonts.putPackFile('cjk-sc', 'NotoSansSC-Regular.otf', blob(2));
    await fonts.putPackFile('cjk-sc', 'NotoSerifSC-Regular.otf', blob(3));
    await fonts.removePack('emoji');
    expect((await fonts.listPacks()).map(e => e.id).sort()).toEqual(['cjk-sc/NotoSansSC-Regular.otf', 'cjk-sc/NotoSerifSC-Regular.otf']);
    await fonts.removePack('cjk-sc');
    expect(await fonts.listPacks()).toEqual([]);
  });

  it('lists only pack files, not fonts that belong to a project', async () => {
    const db = await freshDb();
    await db.put('fonts', { id: 'p1/x.otf', projectId: 'p1', fileName: 'x.otf', blob: blob(9), size: 1 });
    const fonts = createFontStore(db);
    await fonts.putPackFile('emoji', 'NotoColorEmoji.ttf', blob(1));
    expect((await fonts.listPacks()).map(e => e.id)).toEqual(['emoji/NotoColorEmoji.ttf']);
  });

  it('stores bytes where Blobs are refused, and still returns a Blob', async () => {
    const db = await freshDb();
    const fonts = createFontStore(db, { blobs: false });
    const put = await fonts.putPackFile('emoji', 'NotoColorEmoji.ttf', blob(4, 5));
    expect(put.blob).toBeInstanceOf(Blob);
    expect((await db.get('fonts', 'emoji/NotoColorEmoji.ttf'))?.blob).toBeInstanceOf(ArrayBuffer);
    const [got] = await fonts.listPacks();
    expect(got.blob).toBeInstanceOf(Blob);
    expect(await readBlob(got.blob)).toEqual([4, 5]);
  });
});
