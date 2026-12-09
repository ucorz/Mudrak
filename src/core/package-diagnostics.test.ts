import { describe, expect, it } from 'vitest';
import { MSG } from './messages';
import { packageDiagnostics, withPackageDiagnostics } from './package-diagnostics';
import type { Diagnostic } from './types';

const main = { path: 'main.typ', text: '= Title\n\n#import "@preview/nope:1.0.0": *\nText\n' };

describe('packageDiagnostics', () => {
  it('reports a missing package where it is imported', () => {
    const out = packageDiagnostics(['@preview/nope:1.0.0'], [main], 'main.typ');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ path: 'main.typ', line: 3, col: 1, severity: 'error', message: MSG.packageMissing('@preview/nope:1.0.0') });
    expect(out[0].package).toBeUndefined();
    expect(out[0]).toMatchObject({ endLine: 3, endCol: [...'#import "@preview/nope:1.0.0": *'].length + 1 });
  });

  it('reports a spec that no file mentions at the main file, line 1', () => {
    const out = packageDiagnostics(['@preview/dep:2.0.0'], [main], 'main.typ');
    expect(out).toEqual([{
      path: 'main.typ', severity: 'error', message: MSG.packageMissing('@preview/dep:2.0.0'), line: 1, col: 1, endLine: 1, endCol: 1,
    }]);
  });

  it('prefers the main file, then the files in order', () => {
    const other = { path: 'a.typ', text: '#import "@preview/nope:1.0.0"\n' };
    expect(packageDiagnostics(['@preview/nope:1.0.0'], [other, main], 'main.typ')[0]).toMatchObject({ path: 'main.typ', line: 3 });
    expect(packageDiagnostics(['@preview/nope:1.0.0'], [other, main], 'b.typ')[0]).toMatchObject({ path: 'a.typ', line: 1 });
  });
});

describe('withPackageDiagnostics', () => {
  const raw = (message: string, extra: Partial<Diagnostic> = {}): Diagnostic => ({
    path: 'main.typ', severity: 'error', message, line: 3, col: 9, endLine: 3, endCol: 31, ...extra,
  });

  it("drops the engine's messages about a missing package and adds the clear one", () => {
    const out = withPackageDiagnostics([
      raw('package not found (searched for @preview/nope:1.0.0)'),
      raw('unknown variable: x', { line: 4 }),
      raw('package not found (searched for @preview/nope:1.0.0)', { path: 'lib.typ', package: '@preview/a:1.0.0' }),
    ], ['@preview/nope:1.0.0'], [main], 'main.typ');
    expect(out.map(d => d.message)).toEqual(['unknown variable: x', MSG.packageMissing('@preview/nope:1.0.0')]);
  });

  it('returns the diagnostics unchanged when nothing is missing', () => {
    const list = [raw('unknown variable: x')];
    expect(withPackageDiagnostics(list, [], [main], 'main.typ')).toBe(list);
  });
});
