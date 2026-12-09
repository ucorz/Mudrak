// The Export dialog (spec §6.8, §10): PDF, and with storage the project zip and the current file
// (M2-T11), and pages as PNG or SVG (M4-T06), at a scale, for the current page or all of them. It
// loads when the dock's Export button (pdf-export.ts) is first used.

export type ImageChoice = { format: 'png' | 'svg'; scale: 1 | 2 | 3; which: 'current' | 'all' };
// `available` says whether there are pages to export; without any, the image buttons are off.
export interface ImageExport { run(choice: ImageChoice): void; available(): boolean }

export function buildExportDialog(opts: { onPdf(): void; onZip?(): void; onFile?(): void; images?: ImageExport }): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-export';
  dialog.setAttribute('aria-labelledby', 'export-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="export-title">Export</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body"><button type="button" class="btn-secondary" data-testid="export-pdf">PDF of the main file</button>' +
    (opts.onZip ? '<button type="button" class="btn-secondary" data-testid="export-zip">Project as .zip</button>' : '') +
    (opts.onFile ? '<button type="button" class="btn-secondary" data-testid="export-file">Current file</button>' : '') +
    (opts.images ? '<fieldset class="export-images"><legend>Pages as images</legend><div class="export-image-options">' +
      '<label for="export-scale">Scale</label><select id="export-scale"><option value="1">1×</option><option value="2" selected>2×</option><option value="3">3×</option></select>' +
      '<label for="export-pages">Pages</label><select id="export-pages"><option value="current" selected>Current page</option><option value="all">All pages</option></select></div>' +
      '<div class="export-image-buttons"><button type="button" class="btn-secondary" data-testid="export-png">PNG</button>' +
      '<button type="button" class="btn-secondary" data-testid="export-svg">SVG</button></div></fieldset>' : '') +
    '</div>';
  document.body.append(dialog);

  const imageButtons = [...dialog.querySelectorAll<HTMLButtonElement>('.export-image-buttons button')];
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  const choice = (testid: string, run: (() => void) | undefined) => dialog.querySelector(`[data-testid="${testid}"]`)?.addEventListener('click', () => {
    dialog.close();
    run?.();
  });
  choice('export-pdf', opts.onPdf);
  choice('export-zip', opts.onZip);
  choice('export-file', opts.onFile);
  const select = (id: string) => dialog.querySelector<HTMLSelectElement>(`#${id}`)?.value;
  const image = (format: 'png' | 'svg') => () => opts.images?.run({
    format, scale: Number(select('export-scale') ?? 2) as 1 | 2 | 3, which: select('export-pages') === 'all' ? 'all' : 'current',
  });
  choice('export-png', image('png'));
  choice('export-svg', image('svg'));
  return {
    open() {
      for (const b of imageButtons) b.disabled = !opts.images?.available();
      if (!dialog.open) dialog.showModal();
    },
  };
}
