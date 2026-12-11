// Tab and Shift+Tab stay inside an open modal dialog (spec §10 Accessibility, M6-T04). A modal
// <dialog> makes the page behind it inert, but browsers still let Tab leave the last control for the
// browser's own toolbar; this sends it round to the first control instead, and Shift+Tab the other way.
// Option+Tab counts: it is how Safari moves to buttons and links (its plain Tab visits only fields).
const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]',
].join(', ');

function focusables(dialog: HTMLDialogElement): HTMLElement[] {
  // tabIndex -1 (a roving item in a list or grid) is reachable by arrows, not by Tab.
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest('[inert], [hidden]'));
}

// The dialog Tab belongs to: the one holding focus, or else the last modal one opened.
function activeDialog(doc: Document): HTMLDialogElement | null {
  const holding = doc.activeElement?.closest<HTMLDialogElement>('dialog[open]');
  if (holding?.matches(':modal')) return holding;
  const modal = [...doc.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter(d => d.matches(':modal'));
  return modal.at(-1) ?? null;
}

export function trapDialogFocus(doc: Document): void {
  doc.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.defaultPrevented || e.ctrlKey || e.metaKey) return;
    const dialog = activeDialog(doc);
    if (!dialog) return;
    const items = focusables(dialog);
    const active = doc.activeElement;
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    const outside = !dialog.contains(active);
    if (e.shiftKey && (outside || active === first)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (outside || active === last)) {
      e.preventDefault();
      first.focus();
    }
  });
}
