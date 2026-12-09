import { describe, expect, it } from 'vitest';
import { LIMITS } from '../core/constants';
import { classifyFile } from './classify';

// Spec §7.2 step 6: what opens in the editor (text) and what is kept as bytes (binary).
const ascii = (n: number) => new Uint8Array(n).fill(0x61);
const utf8 = (s: string) => new TextEncoder().encode(s);

describe('classifyFile', () => {
  it('reads a known text extension holding UTF-8 as text', () => {
    expect(classifyFile('a.typ', utf8('= Hi'))).toBe('text');
  });

  it('keeps a PNG as binary', () => {
    expect(classifyFile('a.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]))).toBe('binary');
  });

  it('sniffs a file without an extension', () => {
    expect(classifyFile('notes', utf8('hello'))).toBe('text');
  });

  it('keeps a file with a NUL byte as binary', () => {
    expect(classifyFile('data.bin', new Uint8Array([0x61, 0x00, 0x62]))).toBe('binary');
  });

  it('keeps text too large to edit as binary', () => {
    expect(classifyFile('big.typ', ascii(6 * 1024 * 1024))).toBe('binary');
    expect(classifyFile('ok.typ', ascii(LIMITS.maxEditableTextBytes))).toBe('text');
  });

  it('keeps invalid UTF-8 as binary', () => {
    expect(classifyFile('bad.typ', new Uint8Array([0x3d, 0x20, 0xff]))).toBe('binary');
  });

  it('sniffs an unknown extension only up to the sniff limit', () => {
    expect(classifyFile('x.unknown', ascii(2 * 1024 * 1024))).toBe('binary');
    expect(classifyFile('x.unknown', ascii(LIMITS.textSniffMaxBytes))).toBe('text');
  });

  it('matches the extension in any letter case', () => {
    expect(classifyFile('REFS.BIB', utf8('@book{a,}'))).toBe('text');
  });
});
