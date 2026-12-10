import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSymTxt } from './symbols.mjs';

// The symbol data (spec §9.2, M4-T02), generated from codex 0.3.0's sym.txt by `npm run symbols`.
const symbols = JSON.parse(readFileSync('src/app/editor/symbols.json', 'utf8')) as [string, string][];
const names = symbols.map(([name]) => name);

describe('symbols.json', () => {
  it('has exactly 1,189 entries', () => {
    expect(symbols).toHaveLength(1189);
  });

  it('holds the symbols Typst 0.15 knows, with their values', () => {
    for (const entry of [
      ['arrow.r', '→'], ['alpha', 'α'], ['paren.r', ')'], ['brace.r', '}'], ['space.nobreak', '\u00A0'],
      ['gt.closed', '⊳'], ['gender.female', '♀\uFE0E'], ['control.dc.one', '␑'], ['slash', '/'], ['infinity', '∞'],
    ]) expect(symbols).toContainEqual(entry);
  });

  it('leaves out deprecated symbols and names without a value', () => {
    for (const name of ['gt.tri', 'join', 'join.r', 'paren']) expect(names).not.toContain(name);
  });

  it('has well-formed names, each once', () => {
    for (const name of names) expect(name).toMatch(/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)*$/);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('parseSymTxt', () => {
  it('reads base symbols and their variants, skipping comments and names without a value', () => {
    expect(parseSymTxt('// Delimiters.\nparen\n  .l (\n  .r )  // closing\n\nslash /\n')).toEqual([['paren.l', '('], ['paren.r', ')'], ['slash', '/']]);
  });

  it('prefixes the names inside a submodule', () => {
    expect(parseSymTxt('gender {\n  female ♀\n    .double ⚢\n  dc // Device Control\n    .one ␑\n}\nalpha α')).toEqual([
      ['gender.female', '♀'], ['gender.female.double', '⚢'], ['gender.dc.one', '␑'], ['alpha', 'α'],
    ]);
  });

  it('leaves out a deprecated variant, and a deprecated base with all its variants', () => {
    expect(parseSymTxt('gt >\n  @deprecated: use gt.closed\n  .tri ⊳\n  .closed ⊳\n@deprecated: use bowtie\njoin ⨝\n  .r ⟖\nbowtie ⋈')).toEqual([
      ['gt', '>'], ['gt.closed', '⊳'], ['bowtie', '⋈'],
    ]);
  });

  it('decodes code points and variation selectors', () => {
    expect(parseSymTxt('a \\u{7B}\nb ♀\\vs{text}\nc ☺\\vs{emoji}\nd x\\vs{2}')).toEqual([
      ['a', '{'], ['b', '♀\uFE0E'], ['c', '☺\uFE0F'], ['d', 'x\uFE01'],
    ]);
  });
});
