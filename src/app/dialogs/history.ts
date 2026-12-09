import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { HistoryEntry } from '../../core/types';

// The History dialog (spec §9.3): the open file's versions, newest first. Choosing one shows a
// read-only diff (@codemirror/merge, loaded only then) between that version and the current text,
// with "Restore this version". Paths and texts go in as text, never as markup.

const REASON: Record<HistoryEntry['reason'], string> = {
  interval: 'While editing', save: 'Saved', 'before-restore': 'Before restore',
  'before-sync-overwrite': 'Before a sync overwrite', 'before-conflict': 'Before a conflict was resolved',
};
const when = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
// Both sides are read-only and named, so screen readers can tell them apart (axe: aria-input-field-name).
const side = (label: string) => [EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.lineWrapping, EditorView.contentAttributes.of({ 'aria-label': label })];

export function mountHistoryDialog(deps: {
  current(): { path: string; text: string } | null;
  versions(path: string): Promise<HistoryEntry[]>;
  restore(path: string, text: string): Promise<void>;
  notify(text: string): void;
}): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-history';
  dialog.className = 'history-dialog';
  dialog.setAttribute('aria-labelledby', 'history-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="history-title">History</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body history-body"><div><p class="history-empty" hidden>No versions yet. Press Ctrl/Cmd+S to save one.</p>' +
    '<ul class="history-list" role="listbox" aria-label="Versions"></ul></div>' +
    '<div class="history-diff"></div></div>' +
    '<div class="dialog-footer"><button type="button" class="btn-primary" data-restore disabled>Restore this version</button></div>';
  document.body.append(dialog);
  const title = dialog.querySelector('h2');
  const list = dialog.querySelector('ul');
  const empty = dialog.querySelector<HTMLElement>('.history-empty');
  const diff = dialog.querySelector<HTMLElement>('.history-diff');
  const restoreButton = dialog.querySelector<HTMLButtonElement>('[data-restore]');
  let shown: { destroy(): void } | null = null;
  let chosen: HistoryEntry | null = null;
  let token = 0;
  const failed = (err: unknown) => deps.notify(err instanceof Error ? err.message : String(err));

  const clearDiff = () => {
    shown?.destroy();
    shown = null;
    diff?.replaceChildren();
  };

  async function choose(entry: HistoryEntry, row: HTMLElement): Promise<void> {
    const mine = ++token;
    chosen = entry;
    for (const other of list?.querySelectorAll('[role="option"]') ?? []) other.setAttribute('aria-selected', String(other === row));
    if (restoreButton) restoreButton.disabled = false;
    const { MergeView } = await import('@codemirror/merge');
    const current = deps.current();
    if (mine !== token || !diff) return;
    clearDiff();
    shown = new MergeView({
      a: { doc: entry.text ?? '', extensions: side('Chosen version') },
      b: { doc: current?.text ?? '', extensions: side('Current text') },
      parent: diff,
    });
  }

  async function render(path: string): Promise<void> {
    if (title) title.textContent = `History of ${path}`;
    const versions = await deps.versions(path);
    list?.replaceChildren(...versions.map((entry, i) => {
      const row = document.createElement('li');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', 'false');
      row.tabIndex = i === 0 ? 0 : -1;
      row.textContent = `${when(entry.createdAt)} · ${REASON[entry.reason]}`;
      row.addEventListener('click', () => void choose(entry, row).catch(failed));
      row.addEventListener('keydown', e => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void choose(entry, row).catch(failed); }
        if (step === 0) return;
        e.preventDefault();
        const next = row.parentElement?.children[i + step];
        if (!(next instanceof HTMLElement)) return;
        row.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      });
      return row;
    }));
    // The empty state sits outside the listbox, which may hold only options (review M2-R).
    if (empty) empty.hidden = versions.length > 0;
  }

  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clearDiff();
    chosen = null;
    if (restoreButton) restoreButton.disabled = true;
  });
  restoreButton?.addEventListener('click', () => {
    const current = deps.current();
    if (!chosen || !current) return;
    const text = chosen.text ?? '';
    void deps.restore(current.path, text).then(() => {
      clearDiff();
      dialog.close();
    }, failed);
  });
  return {
    open() {
      const current = deps.current();
      if (!current) return;
      void render(current.path).catch(failed);
      if (!dialog.open) dialog.showModal();
    },
  };
}
