import { SETTINGS_KEYS } from '../../core/constants';
import { getJsonSetting, setJsonSetting } from '../settings';

// The editor's own settings (spec §9.1, M4-T05): the browser's spellchecker, off by default, and the
// font size, 12 to 20 px. Settings → Editor changes them and the open editor follows at once. They are
// kept in memory too, so they still apply for the visit when the browser blocks storage.

export interface EditorPrefs { spellcheck: boolean; fontSize: number }
export const FONT_SIZES = { min: 12, max: 20, fallback: 14 } as const;

export function fontSizeFrom(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= FONT_SIZES.min && value <= FONT_SIZES.max ? value : FONT_SIZES.fallback;
}

let current: EditorPrefs | null = null;
const listeners = new Set<(prefs: EditorPrefs) => void>();

export function editorPrefs(): EditorPrefs {
  current ??= {
    spellcheck: getJsonSetting<unknown>(SETTINGS_KEYS.spellcheck, false) === true,
    fontSize: fontSizeFrom(getJsonSetting<unknown>(SETTINGS_KEYS.fontSize, FONT_SIZES.fallback)),
  };
  return current;
}

export function setEditorPrefs(change: Partial<EditorPrefs>): void {
  const next = { ...editorPrefs(), ...change };
  next.fontSize = fontSizeFrom(next.fontSize);
  current = next;
  setJsonSetting(SETTINGS_KEYS.spellcheck, next.spellcheck);
  setJsonSetting(SETTINGS_KEYS.fontSize, next.fontSize);
  for (const listener of listeners) listener(next);
}

export function onEditorPrefs(listener: (prefs: EditorPrefs) => void): void {
  listeners.add(listener);
}

// The editor's theme reads the size from this variable, so no editor state has to change.
export function applyFontSize(root: HTMLElement, px: number): void {
  root.style.setProperty('--editor-font-size', `${px}px`);
}
