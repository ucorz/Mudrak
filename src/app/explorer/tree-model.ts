import { basename, dirname } from '../../core/paths';

// The Explorer's file tree as plain data (spec §10), kept apart from the DOM so it can be tested.
// Folders come first, then files, each A–Z ignoring letter case. Depth 0 is the top level.

export interface TreeNode { path: string; name: string; kind: 'file' | 'folder'; children?: TreeNode[]; isMain?: boolean }

const az = (a: TreeNode, b: TreeNode) => {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
  const [la, lb] = [a.name.toLowerCase(), b.name.toLowerCase()];
  if (la !== lb) return la < lb ? -1 : 1;
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
};

const sortAll = (nodes: TreeNode[]): TreeNode[] => {
  nodes.sort(az);
  for (const node of nodes) if (node.children) sortAll(node.children);
  return nodes;
};

// `folders` are the explicit ones (empty folders included); the folders a file's path implies are
// made here.
export function buildTree(files: string[], folders: string[], mainFile: string): TreeNode[] {
  const top: TreeNode[] = [];
  const byPath = new Map<string, TreeNode>();
  const folder = (path: string): TreeNode[] => {
    if (path === '') return top;
    const found = byPath.get(path);
    if (found?.children) return found.children;
    const node: TreeNode = { path, name: basename(path), kind: 'folder', children: [] };
    byPath.set(path, node);
    folder(dirname(path)).push(node);
    return node.children ?? [];
  };
  for (const path of folders) folder(path);
  for (const path of files) {
    const node: TreeNode = { path, name: basename(path), kind: 'file' };
    if (path === mainFile) node.isMain = true;
    folder(dirname(path)).push(node);
  }
  return sortAll(top);
}

export function visibleRows(tree: TreeNode[], expanded: Set<string>): { node: TreeNode; depth: number }[] {
  const rows: { node: TreeNode; depth: number }[] = [];
  const walk = (nodes: TreeNode[], depth: number) => {
    for (const node of nodes) {
      rows.push({ node, depth });
      if (node.children && expanded.has(node.path)) walk(node.children, depth + 1);
    }
  };
  walk(tree, 0);
  return rows;
}

// The path the arrow keys, Home and End move to (ARIA tree pattern); it never leaves the list.
export function moveFocus(rows: { node: TreeNode }[], current: string, key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End'): string {
  if (rows.length === 0) return current;
  const index = rows.findIndex(r => r.node.path === current);
  if (index < 0) return rows[0].node.path;
  const last = rows.length - 1;
  const next = key === 'Home' ? 0 : key === 'End' ? last : key === 'ArrowUp' ? Math.max(0, index - 1) : Math.min(last, index + 1);
  return rows[next].node.path;
}
