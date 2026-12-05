// The app-wide shortcuts (spec §9.6) that main.ts handles before CodeMirror and the browser do.
// The physical key counts too, so Ctrl+S still saves on a Cyrillic or Greek layout instead of
// opening the browser's Save dialog.

export type Shortcut = 'compile' | 'save' | 'exportPdf';

interface KeyPress { key: string; code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

export function shortcutFor(e: KeyPress): Shortcut | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const is = (key: string, code: string) => e.key.toLowerCase() === key || e.code === code;
  if (e.shiftKey) return is('e', 'KeyE') ? 'exportPdf' : null;
  if (is('enter', 'Enter')) return 'compile';
  if (is('s', 'KeyS')) return 'save';
  return null;
}
