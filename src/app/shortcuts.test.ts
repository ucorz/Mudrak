import { describe, expect, it } from 'vitest';
import { shortcutFor } from './shortcuts';

const press = (key: string, code: string, mods: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
  key, code, ctrlKey: mods.ctrl ?? false, metaKey: mods.meta ?? false, shiftKey: mods.shift ?? false, altKey: mods.alt ?? false,
});

describe('shortcutFor', () => {
  it('maps the app shortcuts (spec §9.6), with Ctrl or Cmd', () => {
    expect(shortcutFor(press('Enter', 'Enter', { ctrl: true }))).toBe('compile');
    expect(shortcutFor(press('s', 'KeyS', { meta: true }))).toBe('save');
    expect(shortcutFor(press('E', 'KeyE', { ctrl: true, shift: true }))).toBe('exportPdf');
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
