// Mod+B and Mod+I (spec §9.1, §9.6): wrap the selection in `*…*` or `_…_`, or take the marks away
// when the selection already has them, around it or inside it. An empty selection gets an empty pair
// with the cursor between, and pressing again removes that pair. Pure, so it is tested without an editor.
export function toggleMarks(doc: string, from: number, to: number, mark: '*' | '_'): { from: number; to: number; insert: string; selFrom: number; selTo: number } {
  const selected = doc.slice(from, to);
  if (from > 0 && doc[from - 1] === mark && doc[to] === mark) {
    return { from: from - 1, to: to + 1, insert: selected, selFrom: from - 1, selTo: to - 1 };
  }
  if (selected.length >= 2 && selected.startsWith(mark) && selected.endsWith(mark)) {
    return { from, to, insert: selected.slice(1, -1), selFrom: from, selTo: to - 2 };
  }
  return { from, to, insert: `${mark}${selected}${mark}`, selFrom: from + 1, selTo: to + 1 };
}
