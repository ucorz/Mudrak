import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_FILES } from '../src/core/constants';

const FONTS = 'public/fonts';
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

describe('default fonts', () => {
  it('every FONT_FILES entry is in public/fonts and larger than 10 KB', () => {
    for (const file of FONT_FILES) {
      const path = `${FONTS}/${file}`;
      expect(existsSync(path), `missing ${path}`).toBe(true);
      expect(statSync(path).size, file).toBeGreaterThan(10 * 1024);
    }
  });

  it('each font matches its SHA-256 in fonts.lock.json', () => {
    const lock = readJson<{ tag: string; files: Record<string, string> }>('scripts/fonts.lock.json');
    expect(Object.keys(lock.files)).toEqual([...FONT_FILES]);
    for (const file of FONT_FILES) {
      const hash = createHash('sha256').update(readFileSync(`${FONTS}/${file}`)).digest('hex');
      expect(hash, file).toBe(lock.files[file]);
    }
  });

  it('manifest.json lists exactly FONT_FILES, in order', () => {
    const manifest = readJson<{ version: number; lazy: boolean; fonts: { file: string }[] }>(`${FONTS}/manifest.json`);
    expect(manifest.version).toBe(1);
    expect(manifest.fonts.map(f => f.file)).toEqual([...FONT_FILES]);
  });

  it('when lazy is true, every entry has info', () => {
    const manifest = readJson<{ lazy: boolean; fonts: { file: string; info?: unknown }[] }>(`${FONTS}/manifest.json`);
    if (manifest.lazy) {
      for (const font of manifest.fonts) expect(font.info, font.file).toBeDefined();
    }
  });

  it('the three licence texts are there', () => {
    for (const name of ['OFL-Libertinus.txt', 'GUST-NewCM.txt', 'DejaVu.txt']) {
      expect(statSync(`${FONTS}/LICENSES/${name}`).size, name).toBeGreaterThan(500);
    }
  });
});
