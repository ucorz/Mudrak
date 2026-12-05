import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeDiagnostic, parseRange, type RawDiagnostic } from './diagnostics';

// Real samples from the 0.8.0-rc4 compiler (tests/fixtures/diagnostics.json, captured in M1-T07).
const fixture = JSON.parse(readFileSync('tests/fixtures/diagnostics.json', 'utf8')) as {
  cases: Record<string, { diagnostics: RawDiagnostic[] }>;
};
const sample = (name: string, i = 0) => {
  const raw = fixture.cases[name]?.diagnostics[i];
  if (!raw) throw new Error(`fixture case ${name}[${i}] is missing`);
  return raw;
};

describe('parseRange', () => {
  it('turns the 0-based line:col-line:col range into 1-based numbers', () => {
    expect(parseRange(sample('unknownVariable').range)).toEqual({ line: 3, col: 8, endLine: 3, endCol: 12 });
    expect(parseRange(sample('syntaxError').range)).toEqual({ line: 1, col: 9, endLine: 1, endCol: 9 });
    expect(parseRange(sample('errorInIncludedFile').range)).toEqual({ line: 2, col: 10, endLine: 2, endCol: 11 });
  });

  it('counts columns in code points, as the engine does', () => {
    // "é😀 #nope": `nope` starts at code point 4 (UTF-16 would say 5).
    expect(parseRange(sample('nonAsciiColumns').range)).toEqual({ line: 1, col: 5, endLine: 1, endCol: 9 });
  });

  it('returns null for text it does not recognise', () => {
    for (const bad of ['', '1:2', '1:2-3', 'a:b-c:d', '1:2-3:4 ', '-1:0-0:0']) expect(parseRange(bad), bad).toBeNull();
  });
});

describe('normalizeDiagnostic', () => {
  it('maps a project error', () => {
    expect(normalizeDiagnostic(sample('unknownVariable'))).toEqual({
      path: 'main.typ', package: undefined, severity: 'error', message: 'unknown variable: nope',
      line: 3, col: 8, endLine: 3, endCol: 12,
    });
  });

  it('strips the leading slash from nested paths', () => {
    expect(normalizeDiagnostic(sample('errorInIncludedFile')).path).toBe('chapters/a.typ');
  });

  it('maps warning and the engine trace hints to warning', () => {
    expect(sample('warningWithError', 1).severity).toBe('warning');
    expect(normalizeDiagnostic(sample('warningWithError', 1)).severity).toBe('warning');
    expect(sample('errorInIncludedFile', 1).severity).toBe('hint');
    expect(normalizeDiagnostic(sample('errorInIncludedFile', 1)).severity).toBe('warning');
  });

  it('keeps a package name and falls back to 1:1 for an unreadable range', () => {
    const d = normalizeDiagnostic({ package: '@preview/cetz:0.4.2', path: '/src/lib.typ', severity: 'error', range: '?', message: 'm' });
    expect(d).toMatchObject({ package: '@preview/cetz:0.4.2', path: 'src/lib.typ', line: 1, col: 1, endLine: 1, endCol: 1 });
  });

  // A diagnostic with no location (here the main file is missing) keeps an empty path, which the
  // diagnostics list (M1-T09) must show as not clickable.
  it('keeps an empty path when the engine gives no location', () => {
    const d = normalizeDiagnostic(sample('missingMainFile'));
    expect(d).toEqual({ severity: 'error', path: '', line: 1, col: 1, endLine: 1, endCol: 1, message: 'failed to load file (access denied)' });
  });
});
