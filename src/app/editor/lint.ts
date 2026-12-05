import type { Diagnostic as LintDiagnostic } from '@codemirror/lint';
import type { Text } from '@codemirror/state';
import type { Diagnostic } from '../../core/types';

// Engine diagnostics as CodeMirror lint marks (spec §6.6). The engine counts columns in Unicode code
// points and CodeMirror in UTF-16 units, so a column after an emoji is converted (DECISIONS.md, M1-T07).

export function positionToOffset(doc: Text, line: number, col: number): number {
  const target = doc.line(Math.min(Math.max(line, 1), doc.lines));
  let offset = 0;
  let points = 1;
  for (const ch of target.text) {
    if (points >= col) break;
    offset += ch.length;
    points += 1;
  }
  return target.from + offset;
}

// The diagnostics must already be the ones for this document; the caller filters by path.
export function toLintDiagnostics(doc: Text, diagnostics: Diagnostic[]): LintDiagnostic[] {
  return diagnostics.map(d => {
    const from = positionToOffset(doc, d.line, d.col);
    let to = Math.max(from, positionToOffset(doc, d.endLine, d.endCol));
    // An empty range gets the character after it, when there is one on that line.
    if (to === from && from < doc.lineAt(from).to) to = from + 1;
    return { from, to, severity: d.severity, message: d.message };
  });
}
