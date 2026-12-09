import { MSG } from './messages';
import { parseSpec } from './packages-scan';
import type { Diagnostic } from './types';

// A package that couldn't be fetched (offline, downloads off, or a failed download) is reported with
// MSG.packageMissing (spec §6.4) at the line that imports it: in the main file if it does, else in the
// first file that does, else at the main file's first line (a dependency of another package).
export function packageDiagnostics(missing: string[], files: { path: string; text: string }[], mainFile: string): Diagnostic[] {
  const ordered = [...files.filter(f => f.path === mainFile), ...files.filter(f => f.path !== mainFile)];
  return missing.map((spec): Diagnostic => {
    for (const file of ordered) {
      const lines = file.text.split('\n');
      const index = lines.findIndex(line => line.includes(spec));
      if (index < 0) continue;
      // Columns count code points, as the engine's do (src/core/diagnostics.ts).
      const end = [...lines[index].replace(/\r$/, '')].length + 1;
      return { path: file.path, severity: 'error', message: MSG.packageMissing(spec), line: index + 1, col: 1, endLine: index + 1, endCol: end };
    }
    return { path: mainFile, severity: 'error', message: MSG.packageMissing(spec), line: 1, col: 1, endLine: 1, endCol: 1 };
  });
}

// The engine's own messages about a missing package ("package not found (searched for …)") name it
// by `name:version`; they give way to the clear one.
export function withPackageDiagnostics(diagnostics: Diagnostic[], missing: string[], files: { path: string; text: string }[], mainFile: string): Diagnostic[] {
  if (missing.length === 0) return diagnostics;
  const names = missing.flatMap(spec => {
    const parsed = parseSpec(spec);
    return parsed ? [`${parsed.name}:${parsed.version}`] : [];
  });
  const kept = diagnostics.filter(d => !names.some(name => d.message.includes(name)));
  return [...kept, ...packageDiagnostics(missing, files, mainFile)];
}
