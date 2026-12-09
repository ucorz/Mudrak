// A menu at a point: a right-click, a row's "…" button, the keyboard's context-menu key, or the
// project actions button (spec §10). It follows the ARIA menu pattern, keeps inside the window, and
// gives focus back to what opened it. Labels go in as textContent.

export interface MenuItem { label: string; run(): void; testid?: string }

let closeCurrent: ((restore: boolean) => void) | null = null;

export function openMenu(at: { x: number; y: number }, items: MenuItem[], opts: { label: string; returnFocus?: HTMLElement | null }): void {
  closeCurrent?.(false);
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', opts.label);
  const buttons = items.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'context-menu-item';
    button.setAttribute('role', 'menuitem');
    button.tabIndex = -1;
    button.textContent = item.label;
    if (item.testid) button.dataset.testid = item.testid;
    button.addEventListener('click', () => {
      close(false);
      item.run();
    });
    return button;
  });
  menu.append(...buttons);
  document.body.append(menu);
  // Inside the window, even near its right or bottom edge.
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(at.x, window.innerWidth - box.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(at.y, window.innerHeight - box.height - 4))}px`;

  const onPointer = (e: PointerEvent) => {
    if (e.target instanceof Node && !menu.contains(e.target)) close(false);
  };
  function close(restore: boolean) {
    menu.remove();
    document.removeEventListener('pointerdown', onPointer, true);
    closeCurrent = null;
    if (restore) opts.returnFocus?.focus();
  }
  closeCurrent = close;
  document.addEventListener('pointerdown', onPointer, true);
  menu.addEventListener('keydown', e => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : e.key === 'ArrowDown' ? (at + 1) % buttons.length : e.key === 'ArrowUp' ? (at - 1 + buttons.length) % buttons.length : -1;
    if (to >= 0) {
      e.preventDefault();
      buttons[to]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') close(false);
  });
  buttons[0]?.focus();
}
