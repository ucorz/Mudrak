import { MSG } from '../core/messages';
import { type EngineClient, EngineRestartedError } from '../engine/client';
import { mountExportDialog } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import type { ProjectExporter } from './export-project';

// PDF of the main file, downloaded as <project-slug>.pdf (spec §6.8), and the Export dialog in the
// dock. A document with errors gives no PDF, and the message names the first error. Moved out of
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
  const { exporter } = deps;
  const dialog = mountExportDialog(deps.dockActions, {
    onPdf: () => void exportPdf(),
    ...(exporter ? { onZip: () => void exporter.zip(), onFile: () => void exporter.currentFile() } : {}),
  });
  if (deps.framed) dialog.disable();
  return exportPdf;
}
