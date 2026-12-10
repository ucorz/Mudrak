import { describe, expect, it } from 'vitest';
import { formatKey, helpKey, shortcutFor } from './shortcuts';

const press = (key: string, code: string, mods: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
  key, code, ctrlKey: mods.ctrl ?? false, metaKey: mods.meta ?? false, shiftKey: mods.shift ?? false, altKey: mods.alt ?? false,
});

describe('shortcutFor', () => {
  it('maps the app shortcuts (spec §9.6), with Ctrl or Cmd', () => {
    expect(shortcutFor(press('Enter', 'Enter', { ctrl: true }))).toBe('compile');
    expect(shortcutFor(press('s', 'KeyS', { meta: true }))).toBe('save');
    expect(shortcutFor(press('E', 'KeyE', { ctrl: true, shift: true }))).toBe('exportPdf');
  });

  it('opens the palette, quick open and find in project (M4-T04)', () => {
    expect(shortcutFor(press('P', 'KeyP', { ctrl: true, shift: true }))).toBe('palette');
    expect(shortcutFor(press('F1', 'F1'))).toBe('palette');
    expect(shortcutFor(press('p', 'KeyP', { meta: true }))).toBe('quickOpen');
    expect(shortcutFor(press('F', 'KeyF', { ctrl: true, shift: true }))).toBe('findInProject');
    expect(shortcutFor(press('f', 'KeyF', { ctrl: true }))).toBeNull();
    expect(shortcutFor(press('F1', 'F1', { shift: true }))).toBeNull();
  });

  it('follows the physical key on other keyboard layouts', () => {
    expect(shortcutFor(press('ы', 'KeyS', { ctrl: true }))).toBe('save');
    expect(shortcutFor(press('У', 'KeyE', { ctrl: true, shift: true }))).toBe('exportPdf');
  });

  it('ignores everything else', () => {
    expect(shortcutFor(press('s', 'KeyS'))).toBeNull();
    expect(shortcutFor(press('s', 'KeyS', { ctrl: true, alt: true }))).toBeNull();
    expect(shortcutFor(press('S', 'KeyS', { ctrl: true, shift: true }))).toBeNull();
    expect(shortcutFor(press('Enter', 'Enter', { ctrl: true, shift: true }))).toBeNull();
    expect(shortcutFor(press('e', 'KeyE', { ctrl: true }))).toBeNull();
  });
});

// `?` opens Help and shortcuts, but only when it isn't typed into the editor or a field (spec §9.6).
describe('helpKey', () => {
  it('opens Help for ? when nothing is being typed', () => {
    expect(helpKey(press('?', 'Slash', { shift: true }), false)).toBe(true);
    expect(helpKey(press('?', 'Minus'), false)).toBe(true);
  });

  it('leaves ? to the editor and to fields', () => {
    expect(helpKey(press('?', 'Slash', { shift: true }), true)).toBe(false);
  });

  it('ignores ? with Ctrl, Cmd or Alt, and other keys', () => {
    expect(helpKey(press('?', 'Slash', { ctrl: true, shift: true }), false)).toBe(false);
    expect(helpKey(press('?', 'Slash', { meta: true, shift: true }), false)).toBe(false);
    expect(helpKey(press('?', 'Slash', { alt: true, shift: true }), false)).toBe(false);
    expect(helpKey(press('/', 'Slash'), false)).toBe(false);
  });
});

// Alt/Option+Shift+F formats the document (spec §9.6). CodeMirror reads an Option combination on macOS
// as a typed character (Option+Shift+F types "Ï"), so the key is matched by its physical code too.
describe('formatKey', () => {
  it('matches Alt+Shift+F, and Option+Shift+F on macOS', () => {
    expect(formatKey(press('F', 'KeyF', { alt: true, shift: true }))).toBe(true);
    expect(formatKey(press('Ï', 'KeyF', { alt: true, shift: true }))).toBe(true);
  });

  it('ignores F without both Alt and Shift, or with Ctrl or Cmd', () => {
    expect(formatKey(press('f', 'KeyF', { alt: true }))).toBe(false);
    expect(formatKey(press('F', 'KeyF', { shift: true }))).toBe(false);
    expect(formatKey(press('F', 'KeyF', { alt: true, shift: true, ctrl: true }))).toBe(false);
    expect(formatKey(press('F', 'KeyF', { alt: true, shift: true, meta: true }))).toBe(false);
    expect(formatKey(press('G', 'KeyG', { alt: true, shift: true }))).toBe(false);
  });
});
