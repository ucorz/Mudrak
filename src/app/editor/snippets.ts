import { type CompletionResult, snippetCompletion } from '@codemirror/autocomplete';

// The snippets of spec §9.1. Each `${name}` is a field that Tab moves through, its name the default
// text. In CodeMirror a bare number is a field's order, not its text, so the table's column count is
// `${1:2}`: the first field, with 2 in it (DECISIONS.md, M4-T01).
export const SNIPPETS: readonly (readonly [label: string, template: string])[] = [
  ['heading', '= ${title}'],
  ['figure', '#figure(\n  image("${path}"),\n  caption: [${caption}],\n) <${label}>'],
  ['table', '#table(\n  columns: ${1:2},\n  [${a}], [${b}],\n)'],
  ['equation', '$ ${x} $'],
  ['import', '#import "${path}": ${items}'],
  ['show rule', '#show ${selector}: it => ${it}'],
];

// Offered for a word that starts its line, so a sentence ending in "table" doesn't turn into one
// when Enter accepts the list (DECISIONS.md, M4-T01). A `#` typed before the word is replaced too,
// since the snippets bring their own. Asked for (Ctrl+Space) on an empty line, every snippet shows.
export function snippetsAt(before: string, pos: number, explicit: boolean): CompletionResult | null {
  const match = /^\s*(#?)(\w*)$/.exec(before);
  if (!match || (match[2] === '' && !explicit)) return null;
  const [, hash, word] = match;
  const options = SNIPPETS.filter(([label]) => label.startsWith(word))
    .map(([label, template]) => snippetCompletion(template, { label, type: 'keyword', detail: 'snippet' }));
  return options.length > 0 ? { from: pos - hash.length - word.length, options } : null;
}
