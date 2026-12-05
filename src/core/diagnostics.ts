import type { Diagnostic } from './types';

// What typst.ts 0.8.0-rc4 returns with `diagnostics: 'full'` (engine notes, Compiler).
export interface RawDiagnostic { package: string; path: string; severity: string; range: string; message: string }

// The engine writes ranges as "line:col-line:col", 0-based, with columns in Unicode code points
// (pinned by tests/fixtures/diagnostics.json). Editors that count UTF-16 units must convert.
const RANGE = /^(\d+):(\d+)-(\d+):(\d+)$/;

export function parseRange(range: string): { line: number; col: number; endLine: number; endCol: number } | null {
  const m = RANGE.exec(range);
  if (!m) return null;
  const [line, col, endLine, endCol] = m.slice(1).map(n => Number(n) + 1);
  return { line, col, endLine, endCol };
}

export function normalizeDiagnostic(raw: RawDiagnostic): Diagnostic {
  const pos = parseRange(raw.range) ?? { line: 1, col: 1, endLine: 1, endCol: 1 };
  return {
    path: raw.path.replace(/^\/+/, ''),
    package: raw.package === '' ? undefined : raw.package,
    // Anything that isn't an error (warnings, and the "while including …" trace hints) never blocks the preview.
    severity: raw.severity === 'error' ? 'error' : 'warning',
    message: raw.message,
    ...pos,
  };
}
