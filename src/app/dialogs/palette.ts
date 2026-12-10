import './palette.css';
import { fuzzyScore, pathScore } from '../../core/fuzzy';
import { type SearchHit, searchProject } from '../../core/search';
import { listCommands, workspace } from '../commands';

// The palette (spec §9.2, M4-T04): one dialog with three modes. Commands are ranked by fuzzyScore on
// their titles, files by pathScore (the path or its file name, whichever scores better), and find in project runs searchProject 150 ms after the last
// keystroke, with the hits grouped by file. Up and Down move, Enter runs, Esc closes; a click runs
// too. The dialog closes before an action runs, so an action may open a dialog of its own.

export type PaletteMode = 'commands' | 'files' | 'search';
type Row = { label: string; detail?: string; run(): void };

const MODES: Record<PaletteMode, { title: string; placeholder: string; empty: string }> = {
  commands: { title: 'Command palette', placeholder: 'Type a command', empty: 'No matching commands.' },
  files: { title: 'Quick open', placeholder: 'Type a file name', empty: 'No matching files.' },
  search: { title: 'Find in project', placeholder: 'Search the project', empty: 'No results.' },
};
const SEARCH_DEBOUNCE_MS = 150;
const MAX_FILES = 200;
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const keys = (shortcut: string) => shortcut.replace('Mod', MAC ? '⌘' : 'Ctrl');

// Best score first; ties keep the given order.
function ranked<T>(items: T[], score: (item: T) => number | null): T[] {
  return items
    .map((item, i) => ({ item, i, score: score(item) }))
    .filter((r): r is { item: T; i: number; score: number } => r.score !== null)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(r => r.item);
}

function build() {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-palette';
  dialog.className = 'palette-dialog';
  dialog.innerHTML =
    '<input type="text" class="palette-input" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" />' +
    '<p class="palette-status" aria-live="polite"></p><ul class="palette-list" id="palette-list" role="listbox"></ul>';
  document.body.append(dialog);
  const input = dialog.querySelector('input') as HTMLInputElement;
  const status = dialog.querySelector('.palette-status') as HTMLElement;
  const list = dialog.querySelector('ul') as HTMLUListElement;
  let mode: PaletteMode = 'commands';
  let rows: { row: Row; el: HTMLElement }[] = [];
  let active = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const run = (row: Row) => {
    dialog.close();
    row.run();
  };
  const highlight = (index: number) => {
    active = Math.max(0, Math.min(index, rows.length - 1));
    rows.forEach((r, i) => r.el.setAttribute('aria-selected', String(i === active)));
    const el = rows[active]?.el;
    if (el) {
      input.setAttribute('aria-activedescendant', el.id);
      el.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const option = (row: Row) => {
    const el = document.createElement('li');
    el.id = `palette-option-${rows.length}`;
    el.setAttribute('role', 'option');
    el.className = 'palette-option';
    const label = document.createElement('span');
    label.className = 'palette-label';
    label.textContent = row.label;
    el.append(label);
    if (row.detail) {
      const detail = document.createElement('span');
      detail.className = 'palette-detail';
      detail.textContent = row.detail;
      el.append(detail);
    }
    el.addEventListener('click', () => run(row));
    rows.push({ row, el });
    return el;
  };
  // Find in project's hits, one group per file.
  const groups = (hits: SearchHit[], open: (h: SearchHit) => void) => {
    const byPath = new Map<string, SearchHit[]>();
    for (const hit of hits) byPath.set(hit.path, [...(byPath.get(hit.path) ?? []), hit]);
    return [...byPath].map(([path, fileHits], g) => {
      const group = document.createElement('li');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-labelledby', `palette-group-${g}`);
      const heading = document.createElement('div');
      heading.id = `palette-group-${g}`;
      heading.className = 'palette-group';
      heading.textContent = path;
      const inner = document.createElement('ul');
      inner.setAttribute('role', 'none');
      inner.append(...fileHits.map(h => option({ label: h.preview, detail: `${h.line}:${h.col}`, run: () => open(h) })));
      group.append(heading, inner);
      return group;
    });
  };

  const render = () => {
    const query = input.value;
    const ws = workspace();
    rows = [];
    let shown: HTMLElement[] = [];
    let note = '';
    if (mode === 'commands') {
      shown = ranked(listCommands(), c => fuzzyScore(query, c.title)).map(c => option({ label: c.title, ...(c.shortcut ? { detail: keys(c.shortcut) } : {}), run: () => void c.run() }));
    } else if (mode === 'files') {
      const files = ws ? [...ws.files()].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)) : [];
      shown = ranked(files, f => pathScore(query, f)).slice(0, MAX_FILES).map(path => option({ label: path, run: () => ws?.open(path) }));
    } else {
      // Files A–Z, so the groups keep one order whatever order the store lists them in.
      const texts = ws ? [...ws.texts()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)) : [];
      const hits = query !== '' ? searchProject(texts, query) : [];
      shown = groups(hits, h => ws?.open(h.path, h.line, h.col));
      if (query === '') note = 'Type to search the project.';
      else if (hits.length > 0) note = `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`;
    }
    list.replaceChildren(...shown);
    status.textContent = note || (rows.length === 0 ? MODES[mode].empty : '');
    highlight(0);
  };
  const update = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (mode === 'search') timer = setTimeout(render, SEARCH_DEBOUNCE_MS);
    else render();
  };

  input.addEventListener('input', update);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // A search still waiting for its debounce runs first, so Enter takes its first hit.
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
        render();
      }
      const row = rows[active]?.row;
      if (row) run(row);
    }
  });

  return {
    open(next: PaletteMode) {
      mode = next;
      const { title, placeholder } = MODES[mode];
      dialog.setAttribute('aria-label', title);
      input.setAttribute('aria-label', title);
      input.placeholder = placeholder;
      input.value = '';
      list.setAttribute('aria-label', mode === 'search' ? 'Results' : mode === 'files' ? 'Files' : 'Commands');
      render();
      if (!dialog.open) dialog.showModal();
      input.focus();
    },
  };
}

let palette: ReturnType<typeof build> | null = null;

export function openPalette(mode: PaletteMode): void {
  palette ??= build();
  palette.open(mode);
}
