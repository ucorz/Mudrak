// The app-wide shortcuts (spec §9.6) that main.ts handles before CodeMirror and the browser do.
// The physical key counts too, so Ctrl+S still saves on a Cyrillic or Greek layout instead of
// opening the browser's Save dialog.

// The palette's three modes (M4-T04): Mod+Shift+P and F1, Mod+P, Mod+Shift+F.
export type PaletteShortcut = 'palette' | 'quickOpen' | 'findInProject';
export type Shortcut = 'compile' | 'save' | 'exportPdf';

interface KeyPress { key: string; code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

export function shortcutFor(e: KeyPress): Shortcut | PaletteShortcut | null {
  if (e.key === 'F1' && !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)) return 'palette';
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const is = (key: string, code: string) => e.key.toLowerCase() === key || e.code === code;
  if (e.shiftKey) return is('e', 'KeyE') ? 'exportPdf' : is('p', 'KeyP') ? 'palette' : is('f', 'KeyF') ? 'findInProject' : null;
  if (is('p', 'KeyP')) return 'quickOpen';
  if (is('enter', 'Enter')) return 'compile';
  if (is('s', 'KeyS')) return 'save';
  return null;
}

// `?` opens Help and shortcuts when nothing is being typed (spec §9.6): in the editor or a field it is
// just a character. Shift is allowed, since most layouts need it for `?`.
export function helpKey(e: KeyPress, typing: boolean): boolean {
  return e.key === '?' && !typing && !(e.ctrlKey || e.metaKey || e.altKey);
}

// Alt/Option+Shift+F formats the document (spec §9.6), in the editor. CodeMirror reads an Option
// combination on macOS as a typed character (Option+Shift+F types "Ï") and never matches an
// `Alt-Shift-f` binding there, so the physical key counts too, as for the shortcuts above.
export function formatKey(e: KeyPress): boolean {
  return e.altKey && e.shiftKey && !(e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.code === 'KeyF');
}
