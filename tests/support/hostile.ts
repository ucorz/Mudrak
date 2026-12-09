import type { ImportEntry } from '../../src/import/collect';

// Hostile import entries, built in memory (index §6): an import must reject or skip each of these
// without freezing the page, and never read the bytes of a skipped entry.

const bytes = (text: string) => new TextEncoder().encode(text);
export const entry = (path: string, content: string | Uint8Array = ''): ImportEntry => {
  const data = typeof content === 'string' ? bytes(content) : content;
  return { path, size: data.byteLength, read: async () => data };
};

export function traversalEntries(): ImportEntry[] {
  return ['../evil.typ', '/abs.typ', 'C:\\win.typ', 'ok/../../x.typ', 'a//b.typ'].map(path => entry(path, 'x'));
}

export function manyFiles(n: number): ImportEntry[] {
  return Array.from({ length: n }, (_, i) => entry(`f${String(i).padStart(5, '0')}.txt`, 'x'));
}

export function hugeEntry(): ImportEntry {
  return { path: 'huge.bin', size: 2 * 1024 ** 3, read: () => Promise.reject(new Error('must not read')) };
}

export function caseDuplicates(): ImportEntry[] {
  return [entry('Fig.png', 'A'), entry('fig.png', 'a')];
}

export function svgWithScript(): ImportEntry {
  return entry('images/x.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="window.__pwned=2"><script>window.__pwned=1</script></svg>');
}

export function htmlFile(): ImportEntry {
  return entry('page.html', '<!doctype html><script>window.__pwned=3</script>');
}
