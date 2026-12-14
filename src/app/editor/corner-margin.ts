import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

// The buttons in the editor's lower corners float over the text (spec §10). CodeMirror is told they
// cover the content from their top edge down, so it scrolls the cursor into view above them rather
// than under them (M6-U9). `coveredMargins` takes screen positions; the older `scrollMargins` facet is
// deprecated in @codemirror/view 6.44. A hidden button measures 0 high and doesn't count.
export function cornerMargin(strip: () => Element | null | undefined): Extension {
  return EditorView.coveredMargins.of(view => {
    const tops = [...(strip()?.children ?? [])].map(b => b.getBoundingClientRect()).filter(r => r.height > 0).map(r => r.top);
    return tops.length > 0 ? { bottom: Math.min(...tops), elt: view.scrollDOM } : null;
  });
}
