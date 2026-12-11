import './conflicts.css';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { formatSize, isImagePath } from '../editor/viewers';

// The conflict dialog (spec §11.4), generic: a live folder's disk (M4-T09) or Drive (M5-T07) on the
// other side. One row per file: a text file shows a read-only side-by-side diff (@codemirror/merge,
// loaded only then), any other file its sizes and dates. Each row has Keep local, Keep <other>
// version and Keep both, and with several rows "Apply to all". A choice is needed for every file, so
// Escape doesn't close it (`closedby="none"`: a prevented `cancel` isn't enough, since browsers let a
// second Escape through); if it closes anyway, an unanswered file is kept both ways, which loses
// nothing. Paths and texts go in as text, never as markup. An image shows both versions as
// thumbnails (M5-T07), from blob: URLs that are revoked when the dialog closes.

export interface ConflictItem {
  path: string; kind: 'content' | 'deleted-here' | 'deleted-other';
  localText?: string; otherText?: string; localBlob?: Blob; otherBlob?: Blob;
  localSize?: number; otherSize?: number; localTime?: number; otherTime?: number;
}
export type ConflictChoice = 'keep-local' | 'keep-other' | 'keep-both';

const when = (at: number | undefined) => (at === undefined ? '' : `, ${new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`);
const capital = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
// Both sides are read-only and named, so screen readers can tell them apart (axe: aria-input-field-name).
const side = (label: string) => [EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.lineWrapping, EditorView.contentAttributes.of({ 'aria-label': label })];

function rowFor(item: ConflictItem, other: string, urls: string[]): { row: HTMLLIElement; buttons: Map<ConflictChoice, HTMLButtonElement>; diff: HTMLElement | null } {
  const row = document.createElement('li');
  row.className = 'conflict-row';
  const line = (className: string, text: string) => {
    const p = document.createElement('p');
    p.className = className;
    p.textContent = text;
    row.append(p);
  };
  line('conflict-path', item.path);
  line('conflict-kind', { content: `Changed here and on ${other}.`, 'deleted-here': `Deleted here, changed on ${other}.`, 'deleted-other': `Changed here, deleted on ${other}.` }[item.kind]);
  const actions = document.createElement('div');
  actions.className = 'conflict-actions';
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', `Version of ${item.path} to keep`);
  const buttons = new Map<ConflictChoice, HTMLButtonElement>();
  for (const [choice, label] of [['keep-local', 'Keep local'], ['keep-other', `Keep ${other} version`], ['keep-both', 'Keep both']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = label;
    button.setAttribute('aria-pressed', 'false');
    buttons.set(choice, button);
    actions.append(button);
  }
  row.append(actions);
  if (item.localText !== undefined && item.otherText !== undefined) {
    const diff = document.createElement('div');
    diff.className = 'conflict-diff';
    row.append(diff);
    return { row, buttons, diff };
  }
  if (isImagePath(item.path) && (item.localBlob || item.otherBlob)) {
    const thumbs = document.createElement('div');
    thumbs.className = 'conflict-thumbs';
    for (const [blob, label] of [[item.localBlob, 'Local version'], [item.otherBlob, `${capital(other)} version`]] as const) {
      if (!blob) continue;
      const img = document.createElement('img');
      img.className = 'conflict-thumb';
      img.alt = `${label} of ${item.path}`;
      img.src = URL.createObjectURL(blob);
      urls.push(img.src);
      thumbs.append(img);
    }
    row.append(thumbs);
  }
  const sizeOf = (size: number | undefined, at: number | undefined, gone: boolean) => (gone ? 'deleted' : `${formatSize(size ?? 0)}${when(at)}`);
  line('conflict-meta', `Local: ${sizeOf(item.localSize, item.localTime, item.kind === 'deleted-here')}. ${capital(other)}: ${sizeOf(item.otherSize, item.otherTime, item.kind === 'deleted-other')}.`);
  return { row, buttons, diff: null };
}

export function openConflictDialog(items: ConflictItem[], opts: { otherLabel: 'Drive' | 'disk' }): Promise<Map<string, ConflictChoice>> {
  const other = opts.otherLabel;
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-conflicts';
  dialog.className = 'conflicts-dialog';
  dialog.setAttribute('aria-labelledby', 'conflicts-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="conflicts-title"></h2></div>' +
    '<div class="dialog-body"><p class="conflicts-intro"></p><ul class="conflicts-list"></ul></div>';
  const title = dialog.querySelector('h2');
  if (title) title.textContent = items.length === 1 ? 'This file changed in two places' : `${items.length} files changed in two places`;
  const intro = dialog.querySelector('.conflicts-intro');
  if (intro) intro.textContent = `It changed here and on ${other} since Mudrak last saved it. Choose the version to keep.`;
  const urls: string[] = [];
  const rows = items.map(item => rowFor(item, other, urls));
  dialog.querySelector('ul')?.append(...rows.map(r => r.row));
  const all = document.createElement('input');
  if (items.length > 1) {
    all.type = 'checkbox';
    const label = document.createElement('label');
    label.className = 'conflicts-all';
    label.append(all, ' Apply to all');
    dialog.querySelector('.dialog-body')?.append(label);
  }
  document.body.append(dialog);

  const views: { destroy(): void }[] = [];
  if (rows.some(r => r.diff)) {
    void import('@codemirror/merge').then(({ MergeView }) => {
      if (!dialog.isConnected) return;
      rows.forEach(({ diff }, i) => {
        if (!diff) return;
        views.push(new MergeView({
          a: { doc: items[i].localText ?? '', extensions: side('Local version') },
          b: { doc: items[i].otherText ?? '', extensions: side(`${capital(other)} version`) },
          parent: diff, collapseUnchanged: { margin: 3, minSize: 6 },
        }));
      });
    }, () => undefined);
  }

  return new Promise(resolve => {
    const chosen = new Map<string, ConflictChoice>();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      for (const item of items) if (!chosen.has(item.path)) chosen.set(item.path, 'keep-both');
      for (const view of views) view.destroy();
      for (const url of urls) URL.revokeObjectURL(url);
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(chosen);
    };
    rows.forEach(({ buttons }, i) => {
      for (const [choice, button] of buttons) {
        button.addEventListener('click', () => {
          for (const at of all.checked ? items.map((_, j) => j) : [i]) {
            chosen.set(items[at].path, choice);
            for (const [c, b] of rows[at].buttons) b.setAttribute('aria-pressed', String(c === choice));
          }
          if (chosen.size === items.length) finish();
        });
      }
    });
    dialog.closedBy = 'none';
    dialog.addEventListener('cancel', e => e.preventDefault());
    dialog.addEventListener('close', finish);
    dialog.showModal();
    // The answer that loses nothing has the focus, so Enter never drops a version by accident.
    rows[0]?.buttons.get('keep-both')?.focus();
  });
}
