import type { EngineClient } from '../engine/client';
import { mountExportDialog } from './dialogs/export';
import { downloadBlob, slugify } from './download';
import type { ProjectExporter } from './export-project';

// PDF of the main file, downloaded as <project-slug>.pdf (spec §6.8), and the Export dialog in the
// dock. A document with errors gives no PDF, and the message names the first error. Moved out of
// main.ts to keep that file short.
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
      deps.notify(err instanceof Error ? err.message : deps.failure);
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
