import type { Diagnostic } from '../core/types';

// The summary and the list under the editor (spec §6.6, gati-chitra's #diagnostics-summary and
// #diagnostics). An entry shows file:line:col, a severity icon and the message, and clicking it
// moves the editor there. An entry inside a package shows @preview/name:version, and an entry with
// no location (a missing main file) shows none; neither is clickable.

export interface DiagnosticsView { show(diagnostics: Diagnostic[]): void }

const ICONS = {
  error: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
  warning: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>',
};
const icon = (severity: Diagnostic['severity']) =>
  `<svg class="diagnostic-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" ` +
  `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[severity]}</svg>`;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function summarize(diagnostics: Diagnostic[]): string {
  const errors = diagnostics.filter(d => d.severity === 'error').length;
  const warnings = diagnostics.length - errors;
  const parts: string[] = [];
  if (errors > 0) parts.push(count(errors, 'error'));
  if (warnings > 0) parts.push(count(warnings, 'warning'));
  return parts.join(' · ');
}

function entry(d: Diagnostic, onSelect: (d: Diagnostic) => void): HTMLElement {
  const clickable = !d.package && d.path !== '';
  const el = document.createElement(clickable ? 'button' : 'div');
  el.className = `diagnostic-entry ${d.severity}`;
  if (el instanceof HTMLButtonElement) {
    el.type = 'button';
    el.addEventListener('click', () => onSelect(d));
  }
  const location = d.package ?? (d.path === '' ? '' : `${d.path}:${d.line}:${d.col}`);
  el.innerHTML = icon(d.severity);
  const name = document.createElement('span');
  name.className = 'visually-hidden';
  name.textContent = d.severity === 'error' ? 'Error: ' : 'Warning: ';
  const where = document.createElement('span');
  where.className = 'diagnostic-location';
  where.textContent = location;
  const message = document.createElement('span');
  message.className = 'diagnostic-message';
  message.textContent = d.message;
  el.append(name, ...(location ? [where] : []), message);
  return el;
}

export function mountDiagnostics(summary: HTMLElement, list: HTMLElement, onSelect: (d: Diagnostic) => void): DiagnosticsView {
  let shown = '';
  return {
    show(diagnostics) {
      summary.textContent = summarize(diagnostics);
      // The same diagnostics as last time leave the list as it is, so focus on an entry stays and a
      // click isn't lost to the list being rebuilt under it (M6-T07).
      const key = JSON.stringify(diagnostics);
      if (key === shown) return;
      shown = key;
      list.replaceChildren(...diagnostics.map(d => {
        const li = document.createElement('li');
        li.dataset.testid = 'diagnostic-item';
        li.className = d.severity;
        li.append(entry(d, onSelect));
        return li;
      }));
    },
  };
}
