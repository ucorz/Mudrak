import './present.css';
import { SETTINGS_KEYS } from '../../core/constants';
import type { PageSize } from '../../core/types';
import type { EngineClient } from '../../engine/client';
import { getJsonSetting } from '../settings';
import { isPresentKey, nextPresentPage } from './present-nav';

// Present mode (spec §9.4, M4-T07): one page at a time over everything, full screen when the browser
// allows it (it still works when it doesn't). Arrows, space and PageUp/PageDown move, Home and End
// jump, a click goes forward, Esc or leaving full screen closes. Each page is the worker's SVG shown
// through <img src=blob:>, so nothing of the document runs and its links do nothing here; the next
// page is rendered ahead of time. Inverted pages stay inverted. Loaded on first use.

export function openPresent(engine: Pick<EngineClient, 'renderPages'>, sizes: PageSize[], start: number): () => void {
  const total = sizes.length;
  const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const overlay = document.createElement('div');
  overlay.className = 'present-overlay';
  overlay.classList.toggle('pages-inverted', getJsonSetting<unknown>(SETTINGS_KEYS.invert, false) === true);
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Presentation');
  overlay.tabIndex = -1;
  const image = document.createElement('img');
  image.className = 'present-page';
  const step = document.createElement('div');
  step.className = 'present-step';
  step.setAttribute('aria-live', 'polite');
  overlay.append(image, step);
  document.body.append(overlay);
  // Full screen keeps the focus in the overlay. Without it (refused, or an embed that doesn't allow it)
  // Tab would reach the page behind and Enter its buttons, so that page is inert until this closes.
  const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== overlay && !el.inert);
  for (const el of behind) el.inert = true;

  const urls = new Map<number, Promise<string>>();
  const urlFor = (index: number) => {
    let url = urls.get(index);
    if (!url) {
      url = engine.renderPages([index]).then(([page]) => URL.createObjectURL(new Blob([page?.svg ?? ''], { type: 'image/svg+xml' })));
      urls.set(index, url);
      url.catch(() => urls.delete(index));
    }
    return url;
  };
  let current = Math.max(0, Math.min(start, total - 1));
  let closed = false;
  const show = (index: number) => {
    current = index;
    const size = sizes[index];
    if (size) image.style.setProperty('--page-ratio', String(size.width / size.height));
    image.alt = `Page ${index + 1} of ${total}`;
    step.textContent = `${index + 1} / ${total}`;
    void urlFor(index).then(url => {
      if (closed || current !== index) return;
      image.src = url;
      overlay.dataset.page = String(index);
    }, () => undefined);
    if (index + 1 < total) void urlFor(index + 1).catch(() => undefined);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (isPresentKey(e.key)) show(nextPresentPage(current, e.key, total));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  // Esc in full screen leaves full screen before any key event, so leaving it closes too.
  const onFullscreen = () => { if (!document.fullscreenElement) close(); };
  const onClick = () => show(nextPresentPage(current, 'ArrowRight', total));
  function close(): void {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFullscreen);
    if (document.fullscreenElement === overlay) void document.exitFullscreen().catch(() => undefined);
    overlay.remove();
    for (const el of behind) el.inert = false;
    for (const url of urls.values()) void url.then(u => URL.revokeObjectURL(u), () => undefined);
    returnFocus?.focus();
  }
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', onClick);
  overlay.requestFullscreen?.().then(() => document.addEventListener('fullscreenchange', onFullscreen), () => undefined);
  overlay.focus();
  show(current);
  return close;
}
