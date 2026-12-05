// The Export button in the dock and its dialog (spec §6.8, §10). Export is the only filled (accent)
// button in the app. The dialog offers PDF for now; later tasks add ZIP, the current file, PNG and SVG.

export interface ExportDialog { open(): void; close(): void; disable(): void }

const ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>';

export function mountExportDialog(actions: HTMLElement, opts: { onPdf(): void }): ExportDialog {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'btn-export';
  button.className = 'icon-btn action-btn';
  button.dataset.testid = 'btn-export';
  button.setAttribute('aria-label', 'Export');
  button.title = 'Export (Ctrl/Cmd+Shift+E)';
  button.innerHTML = `${ICON}<span class="action-label">Export</span>`;
  actions.append(button);

  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-export';
  dialog.setAttribute('aria-labelledby', 'export-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="export-title">Export</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body"><button type="button" class="btn-secondary" data-testid="export-pdf">PDF of the main file</button></div>';
  document.body.append(dialog);

  const api: ExportDialog = {
    open: () => { if (!dialog.open) dialog.showModal(); },
    close: () => dialog.close(),
    disable: () => { button.disabled = true; },
  };
  button.addEventListener('click', api.open);
  dialog.querySelector('[data-close]')?.addEventListener('click', api.close);
  dialog.querySelector('[data-testid="export-pdf"]')?.addEventListener('click', () => {
    api.close();
    opts.onPdf();
  });
  return api;
}
