import { MSG } from '../core/messages';
import { type EngineClient, EngineRestartedError } from '../engine/client';
import { createZipClient, type ZipClient } from '../import/zip-client';
import { registerCommand } from './commands';
import type { ImageChoice } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import type { ProjectExporter } from './export-project';
import { lazyOpen } from './lazy';
import type { PreviewApi } from './preview/preview';
import { mountShareButton, type ShareSource } from './share-ui';

// PDF of the main file, downloaded as <project-slug>.pdf (spec §6.8), and the dock's Share button and
// Export dialog. A document with errors gives no PDF, and the message names the first error. Moved out of
// main.ts to keep that file short.

// An export waits behind the compile in the worker, so the watchdog's restart (a compile that ran
// too long) can catch it: the dock then says what the watchdog says. The export itself isn't timed.
const EXPORT_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';

export function exportFailureText(err: unknown, failure: string): string {
  if (err instanceof EngineRestartedError) return MSG.compileTimeout;
  return err instanceof Error ? err.message : failure;
}

export function mountPdfExport(deps: {
  dockActions: HTMLElement; client: EngineClient; mainFile(): string; projectName: string;
  exporter: ProjectExporter | null; framed: boolean; notify(text: string): void; failure: string;
  preview: Pick<PreviewApi, 'currentPage' | 'pageSizes'>;   // the pages for PNG and SVG export (M4-T06)
  share: ShareSource;   // the project's files and texts, for a share link (M4-T08)
}): () => Promise<void> {
  const exportPdf = async () => {
    if (deps.framed) return;
    try {
      const bytes = await deps.client.exportPdf(deps.mainFile());
      downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${slugify(deps.projectName)}.pdf`);
    } catch (err) {
      deps.notify(exportFailureText(err, deps.failure));
    }
  };
  // Pages as PNG or SVG (M4-T06): the code loads on first use. The files come from the user's
  // document, so they download as plain files (spec §12.2 item 3).
  let zip: ZipClient | null = null;
  const exportImages = async ({ format, scale, which }: ImageChoice) => {
    const sizes = deps.preview.pageSizes();
    if (deps.framed || sizes.length === 0) return;
    const pages = which === 'all' ? sizes.map((_, i) => i) : [Math.min(deps.preview.currentPage(), sizes.length - 1)];
    // A chunk that can't load (offline before it was cached) says so, not the browser's import error.
    const loaded = await import('./export-images').catch(() => null);
    if (!loaded) return deps.notify(MSG.openFailed);
    try {
      const out = await loaded.exportPages({ format, scale, pages, slug: slugify(deps.projectName), sizes }, { engine: deps.client, zip: (zip ??= createZipClient()) });
      downloadBlob(new Blob([out.blob], { type: 'application/octet-stream' }), out.name);
    } catch (err) {
      deps.notify(exportFailureText(err, deps.failure));
    }
  };
  const { exporter } = deps;
  mountShareButton(deps.dockActions, deps.share, deps.notify);
  // Export is the only filled (accent) button in the app; its dialog loads when first opened (spec §13).
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'btn-export';
  button.className = 'icon-btn action-btn';
  button.dataset.testid = 'btn-export';
  button.setAttribute('aria-label', 'Export');
  button.title = 'Export (Ctrl/Cmd+Shift+E)';
  button.innerHTML = `${EXPORT_ICON}<span class="action-label">Export</span>`;
  deps.dockActions.append(button);
  const openExport = lazyOpen(() => import('./dialogs/export').then(m => m.buildExportDialog({
    onPdf: () => void exportPdf(),
    ...(exporter ? { onZip: () => void exporter.zip(), onFile: () => void exporter.currentFile() } : {}),
    images: { run: choice => void exportImages(choice), available: () => deps.preview.pageSizes().length > 0 },
  })), () => deps.notify(MSG.openFailed));
  button.addEventListener('click', openExport);
  if (deps.framed) button.disabled = true;
  else registerCommand({ id: 'export-images', title: 'Export pages as PNG or SVG…', run: openExport });
  return exportPdf;
}
