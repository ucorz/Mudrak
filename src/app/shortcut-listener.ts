import { type PaletteShortcut, shortcutFor, type Shortcut } from './shortcuts';

// The palette's shortcuts open it in their mode (M4-T04); the palette loads on first use.
const PALETTE = { palette: 'commands', quickOpen: 'files', findInProject: 'search' } as const;
const isPalette = (s: Shortcut | PaletteShortcut): s is PaletteShortcut => s in PALETTE;
const openPalette = (s: PaletteShortcut) => void import('./dialogs/palette').then(m => m.openPalette(PALETTE[s]), () => undefined);

// Mod+Enter compiles now, Mod+S saves now and compiles, Mod+Shift+E exports a PDF, and Mod+Shift+P,
// F1, Mod+P and Mod+Shift+F open the palette (spec §9.6). The
// listener runs from the start, in the capture phase: before CodeMirror (whose default keymap would
// insert a blank line) and before the browser's own Save dialog, even while startup is still running.
// Moved out of main.ts to keep that file short.
export function listenForShortcuts(doc: Document, actions: () => Record<Shortcut, () => void> | null): void {
  doc.addEventListener('keydown', e => {
    const shortcut = shortcutFor(e);
    if (!shortcut) return;
    e.preventDefault();
    e.stopPropagation();
    if (isPalette(shortcut)) openPalette(shortcut);
    else actions()?.[shortcut]();
  }, true);
}
