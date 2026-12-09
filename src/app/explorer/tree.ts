import { dirname } from '../../core/paths';
import { moveFocus, type TreeNode } from './tree-model';

// The file tree (spec §10), following the ARIA tree pattern: one tab stop (roving tabindex), arrow
// keys move, Right and Left open and close folders, Enter opens. Rows are built with DOM calls and
// textContent, never markup, because file names are the user's data.

type Row = { node: TreeNode; depth: number };
const NS = 'http://www.w3.org/2000/svg';

function icon(d: string[]): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const path of d) {
    const el = document.createElementNS(NS, 'path');
    el.setAttribute('d', path);
    svg.append(el);
  }
  return svg;
}
const CHEVRON = ['m9 6 6 6-6 6'];
const MORE = ['M5 12h.01M12 12h.01M19 12h.01'];
const DRAG_TYPE = 'application/x-mudrak-path';
const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

// A name field in the tree: for a new file or folder inside `parent`, or to rename `path`. `done`
// gets the name, or null when cancelled, and returns false to keep the field open (a bad name).
export type TreeEdit = { label: string; initial: string; done(name: string | null): Promise<boolean> } & ({ path: string } | { parent: string; kind: 'file' | 'folder' });
type TreeOpts = {
  onOpen(path: string): void; onContextMenu(path: string, x: number, y: number): void; onToggle(path: string): void;
  onRename?(path: string): void; onDelete?(path: string): void; onMove?(path: string, folder: string): void;
};
const FOLDER = ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'];
const FILE = ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'];

export function mountTree(el: HTMLElement, opts: TreeOpts): { render(rows: { node: TreeNode; depth: number }[], selected: string | null): void; focusPath(p: string): void; edit(e: TreeEdit): void } {
  const tree = document.createElement('div');
  tree.className = 'file-tree';
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-label', 'Files');
  tree.dataset.testid = 'file-tree';
  el.replaceChildren(tree);
  let rows: Row[] = [];
  let current: string | null = null;   // the row that holds the tab stop
  let selectedPath: string | null = null;

  const items = () => [...tree.children] as HTMLElement[];
  const find = (path: string) => items().find(item => item.dataset.path === path);
  const rowOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[role="treeitem"]') : null);
  const isOpen = (i: number) => rows[i + 1] !== undefined && rows[i + 1].depth > rows[i].depth;
  const setStop = (path: string) => {
    current = path;
    for (const item of items()) item.tabIndex = item.dataset.path === path ? 0 : -1;
  };
  const focusPath = (path: string) => {
    const item = find(path);
    if (!item) return;
    setStop(path);
    item.focus();
  };
  const activate = (path: string) => {
    const row = rows.find(r => r.node.path === path);
    if (row?.node.kind === 'folder') opts.onToggle(path);
    else if (row) opts.onOpen(path);
  };

  tree.addEventListener('click', e => {
    const item = rowOf(e.target);
    if (!item?.dataset.path || (e.target instanceof Element && e.target.closest('input'))) return;
    if (e.target instanceof Element && e.target.closest('.tree-more')) {
      const box = (e.target.closest('.tree-more') as HTMLElement).getBoundingClientRect();
      opts.onContextMenu(item.dataset.path, box.left, box.bottom);
      return;
    }
    focusPath(item.dataset.path);
    activate(item.dataset.path);
  });
  tree.addEventListener('focusin', e => {
    const path = rowOf(e.target)?.dataset.path;
    if (path) setStop(path);
  });
  tree.addEventListener('contextmenu', e => {
    const path = rowOf(e.target)?.dataset.path;
    if (!path) return;
    e.preventDefault();
    opts.onContextMenu(path, e.clientX, e.clientY);
  });
  tree.addEventListener('keydown', e => {
    const item = rowOf(e.target);
    const path = item?.dataset.path;
    if (!item || !path) return;
    const index = rows.findIndex(r => r.node.path === path);
    const node = rows[index]?.node;
    if (!node) return;
    let handled = true;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') focusPath(moveFocus(rows, path, e.key));
    else if (e.key === 'ArrowRight') {
      if (node.kind === 'folder' && !isOpen(index)) opts.onToggle(path);
      else if (node.kind === 'folder') focusPath(rows[index + 1].node.path);
    } else if (e.key === 'ArrowLeft') {
      if (node.kind === 'folder' && isOpen(index)) opts.onToggle(path);
      else if (dirname(path) !== '') focusPath(dirname(path));
    } else if (e.key === 'Enter' || e.key === ' ') activate(path);
    else if (e.key === 'F2' && opts.onRename) opts.onRename(path);
    else if (e.key === 'Delete' && opts.onDelete) opts.onDelete(path);
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const box = item.getBoundingClientRect();
      opts.onContextMenu(path, box.left + 16, box.bottom);
    } else handled = false;
    if (handled) e.preventDefault();
  });

  // Drag a row onto a folder, or onto the empty part of the tree for the top level.
  const dropTarget = (target: EventTarget | null) => {
    const item = rowOf(target);
    if (!item) return target === tree ? '' : null;
    const row = rows.find(r => r.node.path === item.dataset.path);
    return row?.node.kind === 'folder' ? row.node.path : null;
  };
  tree.addEventListener('dragstart', e => {
    const path = rowOf(e.target)?.dataset.path;
    if (!path || !e.dataTransfer) return;
    e.dataTransfer.setData(DRAG_TYPE, path);
    e.dataTransfer.effectAllowed = 'move';
  });
  tree.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes(DRAG_TYPE) || dropTarget(e.target) === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    for (const item of items()) item.classList.toggle('drop-target', item === rowOf(e.target));
  });
  tree.addEventListener('dragleave', () => { for (const item of items()) item.classList.remove('drop-target'); });
  tree.addEventListener('drop', e => {
    for (const item of items()) item.classList.remove('drop-target');
    const path = e.dataTransfer?.getData(DRAG_TYPE);
    const folder = dropTarget(e.target);
    if (!path || folder === null || under(folder, path)) return;
    e.preventDefault();
    opts.onMove?.(path, folder);
  });

  const nameField = (edit: TreeEdit, finish: () => void) => {
    const input = document.createElement('input');
    input.className = 'tree-input';
    input.setAttribute('aria-label', edit.label);
    input.value = edit.initial;
    input.spellcheck = false;
    let busy = false;
    const end = async (name: string | null) => {
      if (busy) return;
      busy = true;
      const closed = await edit.done(name);
      busy = false;
      if (closed || name === null) finish();
      else input.focus();
    };
    // The field's keys stay in the field: arrows edit the name, not the tree.
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') void end(input.value.trim());
      if (e.key === 'Escape') void end(null);
    });
    input.addEventListener('click', e => e.stopPropagation());
    input.addEventListener('blur', () => { if (!busy) void end(null); });
    return input;
  };

  const api = {
    render(next: Row[], selected: string | null) {
      const hadFocus = tree.contains(document.activeElement);
      selectedPath = selected;
      rows = next;
      tree.replaceChildren(...rows.map(({ node, depth }, i) => {
        const item = document.createElement('div');
        item.className = 'tree-row';
        item.setAttribute('role', 'treeitem');
        item.dataset.testid = 'tree-item';
        item.dataset.path = node.path;
        item.setAttribute('aria-level', String(depth + 1));
        item.setAttribute('aria-selected', String(node.path === selected));
        if (node.kind === 'folder') item.setAttribute('aria-expanded', String(isOpen(i)));
        item.tabIndex = -1;
        item.draggable = true;
        item.style.setProperty('--depth', String(depth));
        const twisty = document.createElement('span');
        twisty.className = 'tree-twisty';
        if (node.kind === 'folder') twisty.append(icon(CHEVRON));
        const glyph = document.createElement('span');
        glyph.className = 'tree-icon';
        glyph.append(icon(node.kind === 'folder' ? FOLDER : FILE));
        const name = document.createElement('span');
        name.className = 'tree-name';
        name.textContent = node.name;
        item.append(twisty, glyph, name);
        if (node.isMain) {
          const tag = document.createElement('span');
          tag.className = 'tree-tag';
          tag.textContent = 'main';
          item.append(tag);
        }
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'tree-more';
        more.tabIndex = -1;
        more.setAttribute('aria-label', `More actions for ${node.name}`);
        more.append(icon(MORE));
        item.append(more);
        return item;
      }));
      const stop = [current, selected, rows[0]?.node.path].find(p => p && find(p));
      if (stop) setStop(stop);
      if (hadFocus && stop) find(stop)?.focus();
    },
    focusPath,
    // A new item's field sits first inside its folder (or the tree); a rename's field replaces the name.
    edit(e: TreeEdit) {
      const finish = () => {
        api.render(rows, selectedPath);
        if ('path' in e) focusPath(e.path);
      };
      const input = nameField(e, finish);
      if ('path' in e) {
        const name = find(e.path)?.querySelector('.tree-name');
        if (!name) return;
        name.replaceWith(input);
        const dot = e.initial.lastIndexOf('.');
        input.focus();
        input.setSelectionRange(0, dot > 0 ? dot : e.initial.length);
        return;
      }
      const row = document.createElement('div');
      row.className = 'tree-row tree-row-new';
      const parentRow = e.parent === '' ? null : find(e.parent);
      const depth = parentRow ? Number(parentRow.getAttribute('aria-level')) : 0;
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-level', String(depth + 1));
      row.setAttribute('aria-selected', 'false');
      row.style.setProperty('--depth', String(depth));
      const glyph = document.createElement('span');
      glyph.className = 'tree-icon';
      glyph.append(icon(e.kind === 'folder' ? FOLDER : FILE));
      row.append(document.createElement('span'), glyph, input);
      row.firstElementChild?.classList.add('tree-twisty');
      if (parentRow) parentRow.after(row);
      else tree.prepend(row);
      input.focus();
    },
  };
  return api;
}
