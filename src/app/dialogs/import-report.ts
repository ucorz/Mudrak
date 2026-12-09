import { LIMITS } from '../../core/constants';
import { MSG } from '../../core/messages';
import type { SkipReason } from '../../import/plan';
import type { ImportReport } from '../../import/run';
import type { ImportPackages } from '../project-offline';

// The import report (spec §7.2 step 10): what was imported, the main file, fonts, and every skipped
// file with its reason, then (M3-T06) the packages with whether each is stored and the offline verdict. Paths come from the imported
// files, so they go in as textContent.

const MiB = 1024 * 1024;
const size = (bytes: number) => (bytes < MiB ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / MiB).toFixed(1)} MB`);
const REASON: Record<SkipReason, string> = {
  'too-large': MSG.skipTooLarge(`${LIMITS.maxFileBytes / MiB} MB`),
  hidden: MSG.skipHidden,
  'unsafe-path': MSG.skipUnsafePath,
  'case-duplicate': MSG.skipCaseDuplicate,
  'project-limit': MSG.skipLimit,
};

// `mainChoices` are the project's .typ files: with two or more, the report offers to change the main
// file (spec §7.2 step 10), and `onChangeMain` stores the choice.
// `onFonts` opens the Fonts dialog from the fonts line (M3-T07).
export function showImportReport(report: ImportReport, opts: {
  onOpen?(): void; mainChoices?: string[]; onChangeMain?(path: string): void; packages?: ImportPackages; onFonts?(): void;
}): void {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-import-report';
  dialog.setAttribute('aria-labelledby', 'import-report-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="import-report-title">Import report</h2></div>' +
    '<div class="dialog-body"><p class="import-summary"></p><p>Main file: <strong data-testid="import-main"></strong></p>' +
    '<p class="import-change-main" hidden><label>Change <select aria-label="Change the main file"></select></label></p>' +
    '<p class="import-fonts" hidden></p><div class="import-skipped" hidden><p class="import-skipped-title"></p><ul></ul></div>' +
    '<div class="import-packages" hidden><p>Packages:</p><ul></ul><p data-testid="import-offline"></p></div></div>' +
    '<div class="dialog-footer"></div>';
  const set = (selector: string, text: string) => {
    const el = dialog.querySelector<HTMLElement>(selector);
    if (el) el.textContent = text;
    return el;
  };
  set('.import-summary', `Imported ${report.imported} ${report.imported === 1 ? 'file' : 'files'} (${size(report.bytes)}).`);
  const main = set('[data-testid="import-main"]', report.mainFile ?? 'none found; choose one in the Explorer');
  // Nothing imported (a refused zip): there is no main file to speak of.
  if (main?.parentElement && report.imported === 0) main.parentElement.hidden = true;
  const choices = opts.mainChoices ?? [];
  const select = dialog.querySelector('select');
  if (select && opts.onChangeMain && choices.length > 1) {
    select.append(...choices.map(path => new Option(path, path, false, path === report.mainFile)));
    select.addEventListener('change', () => {
      set('[data-testid="import-main"]', select.value);
      opts.onChangeMain?.(select.value);
    });
    const row = dialog.querySelector<HTMLElement>('.import-change-main');
    if (row) row.hidden = false;
  }
  if (report.fonts.length > 0) {
    const fonts = set('.import-fonts', `Fonts: ${report.fonts.join(', ')} `);
    if (fonts) fonts.hidden = false;
    if (fonts && opts.onFonts) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'btn-secondary';
      more.textContent = 'Open fonts…';
      more.addEventListener('click', () => { close(); opts.onFonts?.(); });
      fonts.append(more);
    }
  }
  if (report.skipped.length > 0) {
    const box = dialog.querySelector<HTMLElement>('.import-skipped');
    if (box) box.hidden = false;
    set('.import-skipped-title', `Skipped ${report.skipped.length}:`);
    dialog.querySelector('ul')?.append(...report.skipped.map(s => {
      const row = document.createElement('li');
      // A size or limit comes with the numbers (a refused zip says which rule it broke).
      const numbers = s.detail && (s.reason === 'too-large' || s.reason === 'project-limit') ? ` (${s.detail})` : '';
      row.textContent = `${s.path}: ${REASON[s.reason]}${numbers}`;
      return row;
    }));
  }
  if (opts.packages && opts.packages.specs.length > 0) {
    const box = dialog.querySelector<HTMLElement>('.import-packages');
    if (box) box.hidden = false;
    box?.querySelector('ul')?.append(...opts.packages.specs.map(spec => {
      const row = document.createElement('li');
      row.textContent = `${spec}: ${opts.packages?.missing.includes(spec) ? 'not downloaded' : 'cached'}`;
      return row;
    }));
    // The verdict agrees with the status bar (project-offline's offlineVerdict); none while the app
    // itself can't work offline yet.
    const verdict = set('[data-testid="import-offline"]', opts.packages.verdict ?? '');
    if (verdict) verdict.hidden = opts.packages.verdict === null;
  }
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  const footer = dialog.querySelector('.dialog-footer');
  const button = (label: string, primary: boolean, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = primary ? 'btn-primary' : 'btn-secondary';
    b.textContent = label;
    b.addEventListener('click', run);
    footer?.append(b);
    return b;
  };
  button('Close', !opts.onOpen, close);
  const open = opts.onOpen ? button('Open project', true, () => { close(); opts.onOpen?.(); }) : null;
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  open?.focus();
}
