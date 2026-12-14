import { describe, expect, it } from 'vitest';
import { createFileOpener } from './open-file';

// A fake of the editor tabs and the session: a tab can show any file, but only a text file becomes
// the session's open file (an image shows in the viewer instead). `calls` records what reached the
// editor and the layout, in order. `phone` is the one-panel layout.
function setup(opts: { binary?: string[]; phone?: boolean } = {}) {
  let active: string | null = 'main.typ';
  let text = 'main.typ';
  const calls: string[] = [];
  const tabs = {
    open: async (path: string) => {
      active = path;
      if (!(opts.binary ?? []).includes(path)) text = path;
    },
    active: () => active,
  };
  const open = createFileOpener({
    tabs: () => tabs,
    openPath: () => text,
    goTo: (line, col) => calls.push(`goTo ${line}:${col}`),
    focus: () => calls.push('focus'),
    showEditor: () => calls.push('showEditor'),
    phone: () => opts.phone ?? false,
    focusTab: () => calls.push('focusTab'),
  });
  return { open, calls, active: () => active };
}

describe('createFileOpener', () => {
  it('opens the file, brings the editor forward and goes to the line and column', async () => {
    const t = setup();
    await t.open('chapters/intro.typ', 12, 5);
    expect(t.active()).toBe('chapters/intro.typ');
    expect(t.calls).toEqual(['showEditor', 'goTo 12:5']);
  });

  it('goes to column 1 when only a line is given', async () => {
    const t = setup();
    await t.open('main.typ', 3);
    expect(t.calls).toEqual(['showEditor', 'goTo 3:1']);
  });

  it('focuses the editor when no line is given', async () => {
    const t = setup();
    await t.open('refs.bib');
    expect(t.calls).toEqual(['showEditor', 'focus']);
  });

  it('brings an image forward but moves no cursor', async () => {
    const t = setup({ binary: ['figure.png'] });
    await t.open('figure.png', 4);
    expect(t.active()).toBe('figure.png');
    expect(t.calls).toEqual(['showEditor']);
  });

  it('does nothing without tabs', async () => {
    const calls: string[] = [];
    const open = createFileOpener({
      tabs: () => null, openPath: () => 'main.typ',
      goTo: () => calls.push('goTo'), focus: () => calls.push('focus'), showEditor: () => calls.push('showEditor'),
      phone: () => false, focusTab: () => calls.push('focusTab'),
    });
    await open('main.typ', 2);
    expect(calls).toEqual([]);
  });

  // Review of M6-U2: on a phone, focusing the editor raises the on-screen keyboard, and the tapped tree
  // item is now behind the editor panel, so a file opened just to read puts focus on its tab instead.
  describe('on a phone', () => {
    it('puts focus on the tab, not the editor, when no line is given', async () => {
      const t = setup({ phone: true });
      await t.open('refs.bib');
      expect(t.calls).toEqual(['showEditor', 'focusTab']);
    });

    it('puts focus on the tab of an image', async () => {
      const t = setup({ binary: ['figure.png'], phone: true });
      await t.open('figure.png');
      expect(t.calls).toEqual(['showEditor', 'focusTab']);
    });

    it('still goes to a line, as an error or a heading asks', async () => {
      const t = setup({ phone: true });
      await t.open('main.typ', 7, 2);
      expect(t.calls).toEqual(['showEditor', 'goTo 7:2']);
    });
  });
});
