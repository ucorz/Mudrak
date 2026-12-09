import { MSG } from '../core/messages';
import { registerCommand } from './commands';
import { lazyOpen } from './lazy';
import { showMessage } from './message';
import { helpKey, type PaletteShortcut, shortcutFor, type Shortcut } from './shortcuts';

// The palette's shortcuts open it in their mode (M4-T04); the palette loads on first use.
const PALETTE = { palette: 'commands', quickOpen: 'files', findInProject: 'search' } as const;
const isPalette = (s: Shortcut | PaletteShortcut): s is PaletteShortcut => s in PALETTE;
const openPalette = (s: PaletteShortcut) => void import('./dialogs/palette').then(m => m.openPalette(PALETTE[s]), () => undefined);

// Help and shortcuts (M4-T05) loads on first opening: from the header's Help button, `?` while
// nothing is being typed and no dialog is open, or the palette.
const openHelp = lazyOpen(() => import('./help').then(m => m.helpDialog()), () => showMessage(MSG.openFailed));
const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select') !== null);

// Mod+Enter compiles now, Mod+S saves now and compiles, Mod+Shift+E exports a PDF, and Mod+Shift+P,
// F1, Mod+P and Mod+Shift+F open the palette (spec §9.6). The
// listener runs from the start, in the capture phase: before CodeMirror (whose default keymap would
// insert a blank line) and before the browser's own Save dialog, even while startup is still running.
// Moved out of main.ts to keep that file short.
export function listenForShortcuts(doc: Document, actions: () => Record<Shortcut, () => void> | null): void {
  doc.getElementById('btn-help')?.addEventListener('click', openHelp);
  registerCommand({ id: 'help', title: 'Help and keyboard shortcuts', shortcut: '?', run: openHelp });
  doc.addEventListener('keydown', e => {
    if (helpKey(e, typing(e.target) || doc.querySelector('dialog[open]') !== null)) {
      e.preventDefault();
      openHelp();
      return;
    }
    const shortcut = shortcutFor(e);
    if (!shortcut) return;
    e.preventDefault();
    e.stopPropagation();
    if (isPalette(shortcut)) openPalette(shortcut);
    else actions()?.[shortcut]();
  }, true);
}
