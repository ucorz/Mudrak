import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { isSafeTarPath, normalizeTarPath, readTar } from './tar';

const enc = new TextEncoder();
const dec = new TextDecoder();

function record(name: string, body: Uint8Array, type = '0'): Uint8Array {
  const header = new Uint8Array(512);
  header.set(enc.encode(name).subarray(0, 100), 0);
  header.set(enc.encode(`${body.length.toString(8).padStart(11, '0')}\0`), 124);
  header[156] = type.charCodeAt(0);
  const out = new Uint8Array(512 + Math.ceil(body.length / 512) * 512);
  out.set(header);
  out.set(body, 512);
  return out;
}
const file = (name: string, text: string, type = '0') => record(name, enc.encode(text), type);
const archive = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0) + 1024);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

describe('readTar', () => {
  it('reads the fixture tarball', () => {
    const tar = gunzipSync(new Uint8Array(readFileSync('tests/fixtures/packages/preview-hello-0.1.0.tar.gz')));
    const { entries, unsafe } = readTar(tar);
    expect(unsafe).toEqual([]);
    expect(entries.map(e => e.path)).toEqual(['typst.toml', 'lib.typ']);
    expect(dec.decode(entries[1].bytes)).toBe('#let hello(name) = [Hello, #name!]\n');
    expect(dec.decode(entries[0].bytes)).toContain('name = "hello"');
  });

  it('skips ".", "./" and directories, and strips a leading "./"', () => {
    const { entries } = readTar(archive(file('.', '', '5'), file('./', '', '5'), file('src/', '', '5'), file('./lib.typ', 'x')));
    expect(entries.map(e => e.path)).toEqual(['lib.typ']);
  });

  it('uses a GNU long-name record and a pax path record for the next entry', () => {
    const long = 'a/'.repeat(60) + 'long.typ';
    const gnu = readTar(archive(file('././@LongLink', `${long}\0`, 'L'), file('short', 'g')));
    expect(gnu.entries.map(e => e.path)).toEqual([long]);
    const pax = readTar(archive(file('pax', '20 path=deep/name.typ\n', 'x'), file('short', 'p')));
    expect(pax.entries.map(e => e.path)).toEqual(['deep/name.typ']);
    expect(dec.decode(pax.entries[0].bytes)).toBe('p');
  });

  it('skips a global pax header', () => {
    expect(readTar(archive(file('g', '20 path=zzz/name.typ\n', 'g'), file('a.typ', 'a'))).entries.map(e => e.path)).toEqual(['a.typ']);
  });

  it('reports unsafe paths instead of returning them', () => {
    const names = ['../evil.typ', '/abs.typ', 'a\\b.typ', 'a//b.typ', 'a\u0000b'];
    const pax = names.map(n => file(`${n}`, 'x'));
    const { entries, unsafe } = readTar(archive(...pax.slice(0, 4), file('ok.typ', 'ok')));
    expect(entries.map(e => e.path)).toEqual(['ok.typ']);
    expect(unsafe).toHaveLength(4);
    // A NUL ends a plain header name, so it can only arrive through a pax path.
    const viaPax = readTar(archive(file('pax', `${'a\u0000b'.length + 8} path=a\u0000b\n`, 'x'), file('s', 'x')));
    expect(viaPax.entries).toEqual([]);
    expect(viaPax.unsafe).toHaveLength(1);
  });
});

const withSize = (block: Uint8Array, size: Uint8Array) => { block.set(size, 124); return block; };

describe('readTar, hostile archives', () => {
  it.each(['7', '2', '1', '5', 'S', 'Z'])('judges the path of an entry with typeflag %s', type => {
    const { entries, unsafe } = readTar(archive(file('../evil.typ', 'x', type), file('ok.typ', 'ok')));
    expect(entries.map(e => e.path)).toEqual(['ok.typ']);
    expect(unsafe).toEqual(['../evil.typ']);
  });

  it('does not hide an entry named "/" or "///"', () => {
    expect(readTar(archive(file('/', '', '5'))).unsafe).toEqual(['/']);
    expect(readTar(archive(file('///', 'x'))).unsafe).toEqual(['///']);
  });

  it('still skips "src/" directories', () => {
    expect(readTar(archive(file('src/', '', '5'))).unsafe).toEqual([]);
  });

  it('judges an L path that a later pax path replaces', () => {
    const { entries, unsafe } = readTar(archive(file('l', '../evil.typ\0', 'L'), file('p', '15 path=ok.typ\n', 'x'), file('s', 'x')));
    expect(entries).toEqual([]);
    expect(unsafe.length).toBeGreaterThan(0);
  });

  it('judges every path in a pax body', () => {
    const { entries, unsafe } = readTar(archive(file('p', '19 path=../evil.typ\n15 path=ok.typ\n', 'x'), file('s', 'x')));
    expect(entries).toEqual([]);
    expect(unsafe.length).toBeGreaterThan(0);
  });

  it('does not cut an L body at its first NUL', () => {
    const { entries, unsafe } = readTar(archive(file('l', 'ok.typ\0../../evil.typ\0', 'L'), file('s', 'x')));
    expect(entries).toEqual([]);
    expect(unsafe.length).toBeGreaterThan(0);
  });

  it('judges a header name that a pax path replaces', () => {
    const { entries, unsafe } = readTar(archive(file('p', '15 path=ok.typ\n', 'x'), file('../evil.typ', 'x')));
    expect(entries).toEqual([]);
    expect(unsafe).toEqual(['../evil.typ']);
  });

  describe('a path over 100 bytes, whose header name is cut', () => {
    const full = 'abcdefghi/'.repeat(10) + 'end.typ';   // 107 bytes, '/' at index 99
    it('is read through a GNU L record', () => {
      const { entries, unsafe } = readTar(archive(file('l', `${full}\0`, 'L'), file(full, 'x')));
      expect(unsafe).toEqual([]);
      expect(entries.map(e => e.path)).toEqual([full]);
    });
    it('is read through a pax record', () => {
      const { entries, unsafe } = readTar(archive(file('p', `99 path=${full}\n`, 'x'), file(full, 'x')));
      expect(unsafe).toEqual([]);
      expect(entries.map(e => e.path)).toEqual([full]);
    });
    it('is refused when the cut leaves a ".." segment, which the engine would see', () => {
      const long = `${'a'.repeat(97)}/..b/c.typ`;
      const header = long.slice(0, 100);
      expect(readTar(archive(file('l', `${long}\0`, 'L'), file(header, 'x'))).unsafe).toEqual([header]);
    });
    it.each([['..', '..x/ok.typ'], ['a/..', 'a/..b.typ'], ['./..', './..x']])('refuses header %s with a safe long path', (header, path) => {
      const { entries, unsafe } = readTar(archive(file('l', `${path}\0`, 'L'), file(header, 'x')));
      expect(entries).toEqual([]);
      expect(unsafe.length).toBeGreaterThan(0);
    });
    it('refuses a ustar prefix with a ".." name and a pax path', () => {
      const member = file('..', 'x');
      member.set(enc.encode('ustar\0'), 257);
      member.set(enc.encode('a'), 345);
      const { entries, unsafe } = readTar(archive(file('p', '16 path=a/..z\n', 'x'), member));
      expect(entries).toEqual([]);
      expect(unsafe.length).toBeGreaterThan(0);
    });
    it('still refuses a header name that is not the start of the path', () => {
      for (const header of ['/abs', 'a/../b', 'a\\b']) {
        expect(readTar(archive(file('l', 'ok.typ\0', 'L'), file(header, 'x'))).unsafe).toEqual([header]);
      }
    });
  });

  it('treats a second path record for one entry as unsafe', () => {
    const { entries, unsafe } = readTar(archive(file('l', 'a.typ\0', 'L'), file('l', 'b.typ\0', 'L'), file('s', 'x')));
    expect(entries).toEqual([]);
    expect(unsafe.length).toBeGreaterThan(0);
  });

  it.each([['-1000'], ['-2000'], ['zzz']])('throws on the size %s instead of looping', size => {
    const bad = withSize(file('a.typ', 'x'), enc.encode(`${size}\0`.padStart(12, ' ')));
    expect(() => readTar(archive(bad))).toThrow();
  });

  it('throws on a base-256 size', () => {
    const bad = withSize(file('a.typ', 'x'), new Uint8Array([0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]));
    expect(() => readTar(archive(bad))).toThrow();
  });
});

describe('paths', () => {
  it('isSafeTarPath', () => {
    expect(isSafeTarPath('lib/util.typ')).toBe(true);
    for (const bad of ['', '/a', 'a/../b', '..', 'a//b', 'a\\b', 'a\u0000b', 'a/']) expect(isSafeTarPath(bad)).toBe(false);
  });
  it('normalizeTarPath', () => {
    expect(normalizeTarPath('./lib.typ')).toBe('lib.typ');
    expect(normalizeTarPath('')).toBeNull();
    expect(normalizeTarPath('.')).toBeNull();
    expect(normalizeTarPath('./')).toBeNull();
    expect(normalizeTarPath('../x')).toBeNull();
  });
});
