import { MSG } from '../core/messages';
import { type EngineClient, EngineRestartedError } from '../engine/client';
import { createZipClient, type ZipClient } from '../import/zip-client';
import { registerCommand } from './commands';
import { type ImageChoice, mountExportDialog } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import type { ProjectExporter } from './export-project';
import type { PreviewApi } from './preview/preview';
import { mountShareButton, type ShareSource } from './share-ui';

// PDF of the main file, downloaded as <project-slug>.pdf (spec §6.8), and the dock's Share button and
// Export dialog. A document with errors gives no PDF, and the message names the first error. Moved out of
// main.ts to keep that file short.

// An export waits behind the compile in the worker, so the watchdog's restart (a compile that ran
// too long) can catch it: the dock then says what the watchdog says. The export itself isn't timed.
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
    try {
      const { exportPages } = await import('./export-images');
      const out = await exportPages({ format, scale, pages, slug: slugify(deps.projectName), sizes }, { engine: deps.client, zip: (zip ??= createZipClient()) });
      downloadBlob(new Blob([out.blob], { type: 'application/octet-stream' }), out.name);
    } catch (err) {
      deps.notify(exportFailureText(err, deps.failure));
    }
  };
  const { exporter } = deps;
  mountShareButton(deps.dockActions, deps.share, deps.notify);
  const dialog = mountExportDialog(deps.dockActions, {
    onPdf: () => void exportPdf(),
    ...(exporter ? { onZip: () => void exporter.zip(), onFile: () => void exporter.currentFile() } : {}),
    images: { run: choice => void exportImages(choice), available: () => deps.preview.pageSizes().length > 0 },
  });
  if (deps.framed) dialog.disable();
  else registerCommand({ id: 'export-images', title: 'Export pages as PNG or SVG…', run: dialog.open });
  return exportPdf;
}
