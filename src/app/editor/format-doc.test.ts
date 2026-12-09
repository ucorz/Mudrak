import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { formattedSpec } from './format-doc';

const stateAt = (doc: string, head: number) => EditorState.create({ doc, selection: { anchor: head } });
const apply = (state: EditorState, text: string) => state.update(formattedSpec(state, text)).state;

describe('formattedSpec', () => {
  it('replaces the whole document in one change', () => {
    const next = apply(stateAt('#let   x=1', 0), '#let x = 1\n');
    expect(next.doc.toString()).toBe('#let x = 1\n');
  });

  it('puts the cursor back at the same line and column', () => {
    // Line 2, column 3 ("#le|t") before and after.
    const next = apply(stateAt('= A\n#let   x=1\n', 7), '= A\n#let x = 1\n');
    const head = next.selection.main.head;
    expect(next.doc.lineAt(head).number).toBe(2);
    expect(head - next.doc.lineAt(head).from).toBe(3);
  });

  it('clamps the cursor to a shorter line and a shorter document', () => {
    const shorter = apply(stateAt('#let   x   =   1', 16), '#let x = 1');
    expect(shorter.selection.main.head).toBe(10);
    const fewer = apply(stateAt('a\n\n\n\nb', 6), 'a\n\nb');
    expect(fewer.doc.lineAt(fewer.selection.main.head).number).toBe(3);
  });

  it('is an ordinary edit that undo takes back', () => {
    const spec = formattedSpec(stateAt('#let   x=1', 0), '#let x = 1\n');
    expect(spec.userEvent).toBe('input.format');
  });
});
