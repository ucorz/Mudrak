import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_EXT, FONT_PACKS, fontKey, installedPacks, isFontPath } from './font-packs';

describe('font packs', () => {
  it('fontKey is empty with no fonts and no packs', () => {
    expect(fontKey([], [])).toBe('');
  });

  it('fontKey lists project fonts by id, then the packs', () => {
    expect(fontKey([{ id: 'b', sha256: '2' }, { id: 'a', sha256: '1' }], ['emoji'])).toBe('a:1,b:2,pack:emoji');
    expect(fontKey([], ['emoji', 'cjk-sc'])).toBe('pack:cjk-sc,pack:emoji');
  });

  it('every pack file exists in public/font-packs/ with exactly its bytes', () => {
    for (const pack of FONT_PACKS) {
      for (const { file, bytes } of pack.files) {
        const path = `public/font-packs/${file}`;
        expect(existsSync(path), `missing ${path}`).toBe(true);
        expect(statSync(path).size, file).toBe(bytes);
      }
    }
  });

  it('the three licence texts are there', () => {
    for (const name of ['OFL-NotoSansCJK.txt', 'OFL-NotoSerifCJK.txt', 'OFL-NotoColorEmoji.txt']) {
      expect(statSync(`public/font-packs/LICENSES/${name}`).size, name).toBeGreaterThan(500);
    }
  });

  it('font files are .ttf, .otf and .ttc, in any case', () => {
    expect(FONT_EXT).toEqual(['ttf', 'otf', 'ttc']);
    expect(['fonts/A.otf', 'b.TTF', 'c.ttc', 'd.woff2', 'otf', 'e.otf.typ'].map(isFontPath)).toEqual([true, true, true, false, false, false]);
  });

  it('a pack counts as installed only with every one of its files', () => {
    const ids = (entries: string[]) => installedPacks(entries.map(id => ({ id }))).map(p => p.id);
    expect(ids([])).toEqual([]);
    expect(ids(['cjk-sc/NotoSansSC-Regular.otf'])).toEqual([]);
    expect(ids(['emoji/NotoColorEmoji.ttf', 'cjk-sc/NotoSansSC-Regular.otf', 'cjk-sc/NotoSerifSC-Regular.otf'])).toEqual(['cjk-sc', 'emoji']);
  });
});
