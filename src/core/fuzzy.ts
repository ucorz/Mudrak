// Fuzzy matching for the palette (spec §9.2, M4-T04): case-insensitive and greedy from the left. Each
// query character takes its next occurrence: 1 point, 5 more when it directly follows the previous
// match, 3 more at the start or after `/ . _ -` or a space. A character with no occurrence is no match.
const WORD_START = new Set(['/', '.', '_', '-', ' ']);

export function fuzzyScore(query: string, target: string): number | null {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let score = 0;
  let previous = -1;
  for (const ch of q) {
    const i = t.indexOf(ch, previous + 1);
    if (i < 0) return null;
    score += 1;
    if (previous >= 0 && i === previous + 1) score += 5;
    if (i === 0 || WORD_START.has(t[i - 1])) score += 3;
    previous = i;
  }
  return score;
}

// Quick open's score for a path (M4 review): the better of the whole path and its file name. Scanning
// the path alone takes a folder's letters first, so `main` found `examples/main.typ` worse (14) than
// `chapters/domain.typ` (19).
export function pathScore(query: string, path: string): number | null {
  const whole = fuzzyScore(query, path);
  const name = fuzzyScore(query, path.slice(path.lastIndexOf('/') + 1));
  if (whole === null) return name;
  return name === null ? whole : Math.max(whole, name);
}
