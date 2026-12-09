import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { bracketMatching, HighlightStyle, indentService, LanguageSupport, syntaxHighlighting } from '@codemirror/language';
import { lintGutter } from '@codemirror/lint';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension, Prec } from '@codemirror/state';
import { type EditorView, keymap } from '@codemirror/view';
import { typst_lezer, typstHighlightTag, typstLezerFoldService, typstLezerListKeymap } from 'codemirror-lang-typst/lezer';

// Everything in the editor that needs the Typst language, loaded after the editor itself (spec §9.1,
// like gati-chitra's Mermaid language), so typing works before this chunk or the engine arrives.

export { setDiagnostics } from '@codemirror/lint';

// The package's own style has fixed light-theme colours, so the language comes without it and the
// tags get the --hl-* tokens instead (spec §10): keywords, strings, comments, operators, function
// calls (--hl-id), and labels and references (--hl-property).
const tag = (name: string) => {
  const t = typstHighlightTag[name];
  if (!t) throw new Error(`codemirror-lang-typst has no highlight tag ${name}`);
  return t;
};
const style = HighlightStyle.define([
  { tag: tag('typ-key'), color: 'var(--hl-keyword)' },
  { tag: tag('typ-str'), color: 'var(--hl-string)' },
  { tag: tag('typ-raw'), color: 'var(--hl-string)' },
  { tag: tag('typ-comment'), color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: [tag('typ-op'), tag('typ-num'), tag('typ-marker'), tag('typ-math-delim')], color: 'var(--hl-operator)' },
  { tag: [tag('typ-punct'), tag('typ-math-group')], color: 'var(--hl-bracket)' },
  { tag: [tag('typ-func'), tag('typ-pol')], color: 'var(--hl-id)' },
  { tag: tag('typ-escape'), color: 'var(--hl-property)' },
  { tag: tag('typ-link'), color: 'var(--hl-id)', textDecoration: 'underline' },
  { tag: tag('typ-heading'), fontWeight: '700' },
  { tag: tag('typ-strong'), fontWeight: '700' },
  { tag: tag('typ-emph'), fontStyle: 'italic' },
  { tag: tag('typ-error'), textDecoration: 'underline wavy var(--danger)' },
]);

// Mod+H opens the search panel with the replace field focused (spec §9.6).
const openReplace = (view: EditorView) => {
  openSearchPanel(view);
  view.dom.querySelector<HTMLInputElement>('.cm-search input[name="replace"]')?.focus();
  return true;
};

// A new line keeps the indentation of the line it breaks, one level deeper after an opening bracket.
// The package's own indent service treats the end of a closed call such as `#set text(lang: "en")`
// as still inside it, and indents the next line to the parenthesis (DECISIONS.md, M1-T09).
const typstIndent = indentService.of((context, pos) => {
  const line = context.lineAt(pos, -1);
  const before = line.text.slice(0, pos - line.from);
  const base = /^\s*/.exec(line.text)?.[0].replace(/\t/g, ' '.repeat(context.unit)).length ?? 0;
  return /[([{]\s*$/.test(before) ? base + context.unit : base;
});

export function typstExtensions(): Extension[] {
  // The language with its list and folding helpers, without the package's colours, indent service or
  // syntax linter: engine diagnostics are the one source of lint marks (spec §6.6).
  const language = new LanguageSupport(typst_lezer().language, [typstIndent, typstLezerListKeymap, typstLezerFoldService]);
  return [
    language,
    syntaxHighlighting(style),
    bracketMatching(),
    closeBrackets(),
    // Auto-close `[ ( { " $` (spec §9.1). The default list has `'`, which would get in the way of
    // apostrophes in prose, and lacks `$`.
    EditorState.languageData.of(() => [{ closeBrackets: { brackets: ['[', '(', '{', '"', '$'] } }]),
    search({ top: true }),
    lintGutter(),
    // Backspace between an auto-closed pair deletes both. The editor's default keys come first in the
    // extensions, so the pair's key needs a higher precedence to be asked before them (M4-H2).
    Prec.high(keymap.of(closeBracketsKeymap)),
    keymap.of([...searchKeymap, { key: 'Mod-h', run: openReplace, preventDefault: true }]),
  ];
}
