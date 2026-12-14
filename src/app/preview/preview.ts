import './preview.css';
import { PREVIEW, SETTINGS_KEYS } from '../../core/constants';
import { MSG } from '../../core/messages';
import { engineErrorText } from '../../core/offline-state';
import type { PageSize } from '../../core/types';
import { type CompileResult, type EngineClient, EngineRestartedError } from '../../engine/client';
import engineSizes from '../../../scripts/engine-sizes.json';
import { registerCommand } from '../commands';
import { getJsonSetting, setJsonSetting } from '../settings';
import { installLinkGuard, LOCATION_EVENT, type PreviewLocation } from './links';
import { createPageView } from './pages';
import { fitPageZoom, fitWidthZoom, nextZoom } from './zoom';

export interface PreviewApi {
  show(result: CompileResult): Promise<void>; setZoom(z: number | 'fit-width' | 'fit-page'): void; goToPage(i: number): void; currentPage(): number; engineRestarted(): void;
  pageSizes(): PageSize[];   // the pages shown, for image export (M4-T06)
  holdPages(): void;   // a watchdog stop: the pages shown stay until the next good document (M3-T08)
}
type ZoomMode = number | 'fit-width' | 'fit-page';

// Room kept free around the pages: the floating controls sit in the top and bottom corners
// (spec §10), so the first and last page start below and end above them.
const PAD_X = 16;
const PAD_Y = 52;
const MIB = 1024 * 1024;
// A cached engine is ready in a few hundred milliseconds; the download text waits this long, so a
// visit that downloads nothing never shows "Loading Typst engine… / 28.8 MB".
const PROGRESS_DELAY_MS = 1000;
const [MIN_ZOOM, MAX_ZOOM] = [PREVIEW.zoomSteps[0], PREVIEW.zoomSteps[PREVIEW.zoomSteps.length - 1]];

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const button = (testid: string, label: string, paths: string, extra = '') =>
  `<button class="icon-btn action-btn" type="button" data-testid="${testid}" aria-label="${label}" title="${label}"${extra}>${icon(paths)}<span class="action-label">${label}</span></button>`;

const MARKUP =
  '<div class="preview-scroll" data-testid="preview" role="region" tabindex="0" aria-label="Document preview"></div>' +
  '<div class="preview-float preview-nav" role="group" aria-label="Pages">' +
  button('btn-prev-page', 'Previous page', '<path d="m18 15-6-6-6 6"/>') +
  '<span class="preview-page-indicator" data-testid="page-indicator">0 / 0</span>' +
  button('btn-next-page', 'Next page', '<path d="m6 9 6 6 6-6"/>') +
  '</div>' +
  '<div class="preview-float preview-fit" role="group" aria-label="Fit">' +
  button('btn-fit-width', 'Fit width', '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>', ' aria-pressed="false"') +
  button('btn-fit-page', 'Fit page', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>', ' aria-pressed="false"') +
  button('btn-present', 'Present', '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>') +
  '</div>' +
  '<div class="preview-float preview-invert" role="group" aria-label="Page colours">' +
  button('btn-invert', 'Invert pages', '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>', ' aria-pressed="false"') +
  '</div>' +
  '<div class="preview-float preview-zoom" role="group" aria-label="Zoom">' +
  button('btn-zoom-out', 'Zoom out', '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/>') +
  '<output class="preview-zoom-level" data-testid="zoom-level" aria-live="polite">100%</output>' +
  button('btn-zoom-in', 'Zoom in', '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>') +
  '</div>' +
  '<button class="preview-error-badge" type="button" data-testid="preview-error-badge" title="Go to the first error" hidden></button>' +
  '<div class="preview-progress" data-testid="engine-progress" role="status" hidden></div>';

const isZoomMode = (z: unknown): z is ZoomMode =>
  z === 'fit-width' || z === 'fit-page' || (typeof z === 'number' && z >= MIN_ZOOM && z <= MAX_ZOOM);

export function mountPreview(el: HTMLElement, engine: EngineClient, opts: { onMessage(text: string): void }): PreviewApi {
  el.classList.add('preview-root');
  el.innerHTML = MARKUP;
  const find = <T extends HTMLElement = HTMLElement>(testid: string) => el.querySelector(`[data-testid="${testid}"]`) as T;
  const scroller = find('preview');
  const indicator = find('page-indicator');
  const zoomLevel = find<HTMLOutputElement>('zoom-level');
  const badge = find<HTMLButtonElement>('preview-error-badge');
  const progress = find('engine-progress');
  const fitWidth = find<HTMLButtonElement>('btn-fit-width');
  const fitPage = find<HTMLButtonElement>('btn-fit-page');

  // A render cut short by a watchdog restart isn't an engine failure: the dock keeps saying why.
  const view = createPageView(scroller, pages => engine.renderPages(pages), err => {
    if (!(err instanceof EngineRestartedError)) opts.onMessage(engineErrorText(navigator.onLine));
  });
  const saved = getJsonSetting<unknown>(SETTINGS_KEYS.zoom, 'fit-width');
  let mode: ZoomMode = isZoomMode(saved) ? saved : 'fit-width';
  let zoom = 1;
  let current = 0;
  // After goToPage the scroll position may be clamped at the end; the page asked for stays current
  // until the user scrolls away from where goToPage left it.
  let placedAt: number | null = null;

  const effectiveZoom = () => {
    if (typeof mode === 'number') return mode;
    const width = scroller.clientWidth - 2 * PAD_X;
    if (mode === 'fit-width') {
      const widest = Math.max(0, ...Array.from({ length: view.pageCount() }, (_, i) => view.pageSize(i)?.width ?? 0));
      return widest > 0 && width > 0 ? fitWidthZoom(width, widest) : zoom;
    }
    const size = view.pageSize(current);
    return size && width > 0 ? fitPageZoom(width, scroller.clientHeight - 2 * PAD_Y, size.width, size.height) : zoom;
  };

  // The scroll anchor (spec §6.7): the page under the top edge and how far down it is. On phones the
  // preview is hidden while the editor tab is open, where nothing has a size, so the last anchor
  // taken while it showed is kept, and restored when it shows again.
  type Anchor = { page: number; fraction: number };
  let lastAnchor: Anchor | null = null;
  const showing = () => scroller.clientHeight > 0;
  const anchor = (): Anchor | null => {
    if (!showing()) return lastAnchor;
    if (view.pageCount() === 0) return null;
    const y = scroller.scrollTop + PAD_Y;
    const page = view.pageAt(y);
    const height = view.pageHeight(page);
    return { page, fraction: height > 0 ? (y - view.pageTop(page)) / height : 0 };
  };
  const restore = (a: Anchor | null) => {
    if (!a) return;
    lastAnchor = a;
    if (!showing() || view.pageCount() === 0) return;
    const page = Math.min(a.page, view.pageCount() - 1);
    scroller.scrollTop = view.pageTop(page) + a.fraction * view.pageHeight(page) - PAD_Y;
  };

  const showIndicator = () => {
    indicator.textContent = view.pageCount() === 0 ? '0 / 0' : `${current + 1} / ${view.pageCount()}`;
  };
  // Zoom sets the pages' width and height, never a CSS transform, so text stays sharp (spec §6.7).
  const updateZoom = () => {
    zoom = effectiveZoom();
    view.setZoom(zoom);
    zoomLevel.textContent = `${Math.round(zoom * 100)}%`;
    fitWidth.setAttribute('aria-pressed', String(mode === 'fit-width'));
    fitPage.setAttribute('aria-pressed', String(mode === 'fit-page'));
  };
  const applyZoom = () => {
    const kept = anchor();
    updateZoom();
    restore(kept);
  };
  const setZoom = (z: ZoomMode) => {
    if (!isZoomMode(z)) return;
    mode = z;
    setJsonSetting(SETTINGS_KEYS.zoom, mode);
    applyZoom();
  };

  const scrollToPage = (index: number, yPt = 0) => {
    if (view.pageCount() === 0) return;
    current = Math.max(0, Math.min(index, view.pageCount() - 1));
    scroller.scrollTop = view.pageTop(current) + yPt * zoom * PREVIEW.pxPerPt - PAD_Y;
    placedAt = scroller.scrollTop;
    showIndicator();
  };

  scroller.addEventListener('scroll', () => {
    if (showing()) lastAnchor = anchor();
    if (placedAt !== null && Math.abs(scroller.scrollTop - placedAt) < 2) return;
    placedAt = null;
    current = view.pageAt(scroller.scrollTop + PAD_Y);
    showIndicator();
  }, { passive: true });
  scroller.addEventListener(LOCATION_EVENT, e => {
    const { page, y } = (e as CustomEvent<PreviewLocation>).detail;
    scrollToPage(page, y);
  });
  installLinkGuard(scroller, () => opts.onMessage(MSG.linkBlocked));

  // Ctrl/Cmd+wheel zooms by one step; a trackpad pinch sends many events, so at most one step per
  // 80 ms.
  let lastWheel = 0;
  scroller.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (e.timeStamp - lastWheel < 80) return;
    lastWheel = e.timeStamp;
    setZoom(nextZoom(zoom, e.deltaY < 0 ? 1 : -1));
  }, { passive: false });
  let hidden = !showing();
  new ResizeObserver(() => {
    if (!showing()) {
      hidden = true;
      return;
    }
    if (hidden) {
      hidden = false;
      const kept = lastAnchor;
      updateZoom();
      restore(kept);
    } else if (typeof mode !== 'number') {
      applyZoom();
    }
  }).observe(scroller);

  find('btn-prev-page').addEventListener('click', () => scrollToPage(current - 1));
  find('btn-next-page').addEventListener('click', () => scrollToPage(current + 1));
  fitWidth.addEventListener('click', () => setZoom('fit-width'));
  fitPage.addEventListener('click', () => setZoom('fit-page'));
  // Present mode and inverted pages (M4-T07). Present loads on first use; the inversion is a filter
  // on the pages (spec §6.7), kept as a setting.
  const pageSizes = () => Array.from({ length: view.pageCount() }, (_, i) => view.pageSize(i)).filter((s): s is PageSize => s !== undefined);
  const present = () => {
    const sizes = pageSizes();
    if (sizes.length > 0) void import('./present').then(m => m.openPresent(engine, sizes, current), () => undefined);
  };
  const invertButton = find<HTMLButtonElement>('btn-invert');
  const setInverted = (on: boolean) => {
    scroller.classList.toggle('pages-inverted', on);
    invertButton.setAttribute('aria-pressed', String(on));
    setJsonSetting(SETTINGS_KEYS.invert, on);
  };
  setInverted(getJsonSetting<unknown>(SETTINGS_KEYS.invert, false) === true);
  // WebKit doesn't focus a clicked button, and present mode gives the focus back to what had it.
  const presentButton = find<HTMLButtonElement>('btn-present');
  presentButton.addEventListener('click', () => { presentButton.focus(); present(); });
  invertButton.addEventListener('click', () => setInverted(!scroller.classList.contains('pages-inverted')));
  registerCommand({ id: 'present', title: 'Present', run: present });
  registerCommand({ id: 'invert-pages', title: 'Invert pages', run: () => setInverted(!scroller.classList.contains('pages-inverted')) });
  find('btn-zoom-in').addEventListener('click', () => setZoom(nextZoom(zoom, 1)));
  find('btn-zoom-out').addEventListener('click', () => setZoom(nextZoom(zoom, -1)));
  // The badge goes to the first error it counts, as a click on that entry in the list does (M6-U2).
  badge.addEventListener('click', () => {
    el.ownerDocument.getElementById('diagnostics-summary')?.scrollIntoView({ block: 'nearest' });
    el.ownerDocument.querySelector<HTMLButtonElement>('#diagnostics button.diagnostic-entry.error')?.click();
  });

  // First visit (spec §6.7): the engine download, in MB, at most twice a second. Behind a
  // compressing server the total is unknown (0), so the size measured for this engine version
  // (scripts/engine-sizes.json) stands in.
  const mb = (bytes: number) => bytes / MIB;
  // After a restart (the engine was missing offline) the same watch starts again for the new engine.
  const watchEngine = () => {
    progress.textContent = MSG.engineLoading(0, mb(engineSizes.compiler.raw));
    const reveal = setTimeout(() => { progress.hidden = false; }, PROGRESS_DELAY_MS);
    let shownAt = 0;
    const stopProgress = engine.onProgress(p => {
      const finished = p.total > 0 && p.loaded >= p.total;
      if (p.phase !== 'engine' || (!finished && performance.now() - shownAt < 500)) return;
      shownAt = performance.now();
      progress.textContent = MSG.engineLoading(mb(p.loaded), mb(Math.max(p.total || engineSizes.compiler.raw, p.loaded)));
    });
    engine.ready.then(() => {
      clearTimeout(reveal);
      progress.hidden = true;
      stopProgress();
    }, () => {
      clearTimeout(reveal);
      progress.textContent = engineErrorText(navigator.onLine);
      progress.hidden = false;
      stopProgress();
    });
  };
  watchEngine();
  applyZoom();
  showIndicator();

  return {
    async show(result) {
      const errors = result.diagnostics.filter(d => d.severity === 'error').length;
      badge.hidden = errors === 0;
      badge.textContent = `${errors} ${errors === 1 ? 'error' : 'errors'}`;
      // After a failed compile the last good pages stay (spec §6.7). The engine reports them as
      // `pages`; a project that never compiled has none, and the preview empties.
      if (!result.ok && result.pages.length > 0 && view.pageCount() > 0) return;
      const kept = anchor();
      view.setDocument(result.pages);
      updateZoom();
      restore(kept);
      current = Math.min(current, Math.max(0, view.pageCount() - 1));
      showIndicator();
      await view.refresh();
    },
    setZoom,
    goToPage: index => scrollToPage(index),
    currentPage: () => current,
    pageSizes,
    engineRestarted: watchEngine,
    holdPages: () => view.hold(),
  };
}
