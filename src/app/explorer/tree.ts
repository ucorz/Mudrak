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
const FOLDER = ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'];
const FILE = ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'];

export function mountTree(el: HTMLElement, opts: { onOpen(path: string): void; onContextMenu(path: string, x: number, y: number): void; onToggle(path: string): void }): { render(rows: { node: TreeNode; depth: number }[], selected: string | null): void; focusPath(p: string): void } {
  const tree = document.createElement('div');
  tree.className = 'file-tree';
  tree.setAttribute('role', 'tree');
  tree.setAttribute('aria-label', 'Files');
  tree.dataset.testid = 'file-tree';
  el.replaceChildren(tree);
  let rows: Row[] = [];
  let current: string | null = null;   // the row that holds the tab stop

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
    if (!item?.dataset.path) return;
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
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const box = item.getBoundingClientRect();
      opts.onContextMenu(path, box.left + 16, box.bottom);
    } else handled = false;
    if (handled) e.preventDefault();
  });

  return {
    render(next, selected) {
      const hadFocus = tree.contains(document.activeElement);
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
        return item;
      }));
      const stop = [current, selected, rows[0]?.node.path].find(p => p && find(p));
      if (stop) setStop(stop);
      if (hadFocus && stop) find(stop)?.focus();
    },
    focusPath,
  };
}
