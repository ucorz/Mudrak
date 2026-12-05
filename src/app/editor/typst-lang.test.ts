import { getIndentation } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { typstExtensions } from './typst-lang';

// The indentation a new line gets when Enter is pressed at the end of `doc`.
const indentAfter = (doc: string) => getIndentation(EditorState.create({ doc, extensions: typstExtensions() }), doc.length);

describe('Typst indentation', () => {
  it('keeps the column after a closed call, which the package indents to its parenthesis', () => {
    expect(indentAfter('#set text(lang: "en")')).toBe(0);
    expect(indentAfter('  #image("a.png")')).toBe(2);
  });

  it('indents one level after an opening bracket', () => {
    expect(indentAfter('#figure(')).toBe(2);
    expect(indentAfter('  #let f(x) = {')).toBe(4);
    expect(indentAfter('#block[')).toBe(2);
  });

  it('keeps the indentation of prose', () => {
    expect(indentAfter('Some prose here.')).toBe(0);
    expect(indentAfter('    indented prose')).toBe(4);
  });
});
