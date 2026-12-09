import { shortcutFor, type Shortcut } from './shortcuts';

// Mod+Enter compiles now, Mod+S saves now and compiles, Mod+Shift+E exports a PDF (spec §9.6). The
// listener runs from the start, in the capture phase: before CodeMirror (whose default keymap would
// insert a blank line) and before the browser's own Save dialog, even while startup is still running.
// Moved out of main.ts to keep that file short.
export function listenForShortcuts(doc: Document, actions: () => Record<Shortcut, () => void> | null): void {
  doc.addEventListener('keydown', e => {
    const shortcut = shortcutFor(e);
    if (!shortcut) return;
    e.preventDefault();
    e.stopPropagation();
    actions()?.[shortcut]();
  }, true);
}
