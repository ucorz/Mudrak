// Frame-busting without frame-ancestors (spec §12.2 item 6): GitHub Pages can't send that header, so
// a framed copy of the app says so, its export and Drive actions stay off, and it opens read-only.

// A top window that can't even be read belongs to another origin, so the page is framed.
export function isFramed(win: { top: unknown; self: unknown }): boolean {
  try {
    return win.top !== win.self;
  } catch {
    return true;
  }
}

// The framed banner (index §5 `banner-framed`), put above the workspace.
export function showFramedBanner(root: HTMLElement, text: string): void {
  const banner = document.createElement('div');
  banner.className = 'banner';
  banner.dataset.testid = 'banner-framed';
  banner.setAttribute('role', 'alert');
  banner.textContent = text;
  root.prepend(banner);
}
