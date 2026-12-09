// The text that inserts a symbol at the cursor (spec §9.2, M4-T02). Inside math, or right after a `#`,
// `sym.<name>` is code already; in markup it needs the `#`. Math is told by the `$` signs before the
// cursor on its line: an odd count, not counting escaped ones (`\$`), means the cursor is inside.
export function symbolInsertText(lineBefore: string, name: string): string {
  const dollars = lineBefore.match(/(?<!\\)\$/g)?.length ?? 0;
  return dollars % 2 === 1 || lineBefore.endsWith('#') ? `sym.${name}` : `#sym.${name}`;
}
