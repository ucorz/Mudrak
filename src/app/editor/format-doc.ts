import type { EditorState, TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { MSG } from '../../core/messages';
import { loadFormatter } from './formatter';

// Format document (Alt/Option+Shift+F, `btn-format`, the palette; spec §9.1, M4-T05). Loaded with
// the formatter, on first use.

// The formatted text replaces the document in one change, an ordinary edit that is saved, compiled
// and undone like typing. The cursor keeps its line and column, clamped to the new text.
export function formattedSpec(state: EditorState, text: string): TransactionSpec {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  const next = state.toText(text);
  const target = next.line(Math.min(line.number, next.lines));
  return {
    changes: { from: 0, to: state.doc.length, insert: next },
    selection: { anchor: target.from + Math.min(head - line.from, target.length) },
    scrollIntoView: true,
    userEvent: 'input.format',
  };
}

// A file whose last compile reported an error, or that typstyle can't parse, is left as it is with
// MSG.formatFailed. A formatter that can't load says so with MSG.openFailed.
export async function formatDocument(view: EditorView, hasErrors: () => boolean, notify: (text: string) => void): Promise<void> {
  if (view.state.readOnly) return;
  if (hasErrors()) {
    notify(MSG.formatFailed);
    return;
  }
  let format: (text: string) => string;
  try {
    format = await loadFormatter();
  } catch {
    notify(MSG.openFailed);
    return;
  }
  const before = view.state.doc.toString();
  let after: string;
  try {
    after = format(before);
  } catch {
    notify(MSG.formatFailed);
    return;
  }
  if (after !== before && !view.state.readOnly) view.dispatch(formattedSpec(view.state, after));
}
