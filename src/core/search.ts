// Find in project (spec §9.2, M4-T04): every match of a plain-text query in the given texts, in file
// order, then line order. Lines and columns are 1-based; columns count code points, as the editor's
// cursor does. A preview is the trimmed line, cut to 120 characters around the match.

export interface SearchHit { path: string; line: number; col: number; preview: string }   // 1-based

const PREVIEW_MAX = 120;
const DEFAULT_MAX_HITS = 500;

// A long line is shown from 40 characters before the match, so the match is in view.
function preview(line: string, index: number): string {
  const trimmed = line.trim();
  if (trimmed.length <= PREVIEW_MAX) return trimmed;
  const at = index - (line.length - line.trimStart().length);
  const start = Math.max(0, Math.min(at - 40, trimmed.length - PREVIEW_MAX));
  return trimmed.slice(start, start + PREVIEW_MAX);
}

export function searchProject(files: { path: string; text: string }[], query: string, opts: { caseSensitive?: boolean; maxHits?: number } = {}): SearchHit[] {
  if (query === '') return [];
  const max = opts.maxHits ?? DEFAULT_MAX_HITS;
  const needle = opts.caseSensitive ? query : query.toLowerCase();
  const hits: SearchHit[] = [];
  for (const file of files) {
    const lines = file.text.split(/\r?\n/);
    for (let n = 0; n < lines.length; n += 1) {
      const line = lines[n];
      const hay = opts.caseSensitive ? line : line.toLowerCase();
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
        hits.push({ path: file.path, line: n + 1, col: Array.from(line.slice(0, i)).length + 1, preview: preview(line, i) });
        if (hits.length >= max) return hits;
      }
    }
  }
  return hits;
}
