import { readFileSync } from 'node:fs';
import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { normalizeDiagnostic, type RawDiagnostic } from '../../core/diagnostics';
import type { Diagnostic } from '../../core/types';
import { positionToOffset, toLintDiagnostics } from './lint';

// Real engine samples (tests/fixtures/diagnostics.json): columns count Unicode code points.
const fixture = JSON.parse(readFileSync('tests/fixtures/diagnostics.json', 'utf8')) as {
  cases: Record<string, { files: Record<string, string>; diagnostics: RawDiagnostic[] }>;
};
const sample = (name: string) => {
  const c = fixture.cases[name];
  return { text: c.files['/main.typ'], diagnostics: c.diagnostics.map(normalizeDiagnostic) };
};
const at = (d: Partial<Diagnostic>): Diagnostic => ({
  severity: 'error', path: 'main.typ', line: 1, col: 1, endLine: 1, endCol: 1, message: 'm', ...d,
});

describe('positionToOffset', () => {
  it('turns a 1-based line and code-point column into a document offset', () => {
    const doc = Text.of(['ab', 'é😀 #nope']);
    expect(positionToOffset(doc, 2, 1)).toBe(3);
    expect(positionToOffset(doc, 2, 4)).toBe(3 + 4);   // é is one unit, 😀 two
  });

  it('clamps positions outside the document', () => {
    const doc = Text.of(['ab', 'cd']);
    expect(positionToOffset(doc, 9, 1)).toBe(3);
    expect(positionToOffset(doc, 1, 99)).toBe(2);
    expect(positionToOffset(doc, 0, 0)).toBe(0);
  });
});

describe('toLintDiagnostics', () => {
  it('marks the engine range, counting columns in code points', () => {
    const { text, diagnostics } = sample('nonAsciiColumns');
    const doc = Text.of(text.split('\n'));
    const [mark] = toLintDiagnostics(doc, diagnostics.filter(d => d.severity === 'error'));
    expect(doc.sliceString(mark.from, mark.to)).toBe('nope');
    expect(mark).toMatchObject({ severity: 'error', message: 'unknown variable: nope' });
  });

  it('spans lines', () => {
    const doc = Text.of(['abc', 'def']);
    const [mark] = toLintDiagnostics(doc, [at({ line: 1, col: 2, endLine: 2, endCol: 2 })]);
    expect(doc.sliceString(mark.from, mark.to)).toBe('bc\nd');
  });

  it('gives an empty range one character, so it can be seen', () => {
    const doc = Text.of(['#let x =']);
    const [mark] = toLintDiagnostics(doc, [at({ col: 9, endCol: 9 })]);
    expect(mark.to - mark.from).toBeLessThanOrEqual(1);
    expect(mark.from).toBe(8);
  });

  it('keeps warnings as warnings', () => {
    const doc = Text.of(['Hi **']);
    expect(toLintDiagnostics(doc, [at({ severity: 'warning', col: 4, endCol: 6 })])[0].severity).toBe('warning');
  });
});
