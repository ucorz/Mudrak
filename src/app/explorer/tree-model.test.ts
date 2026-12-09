import { describe, expect, it } from 'vitest';
import { buildTree, moveFocus, visibleRows, type TreeNode } from './tree-model';

// The Explorer's file tree as data (spec §10): folders first, then files, A–Z ignoring case.
const shape = (nodes: TreeNode[]): unknown[] => nodes.map(n => (n.children ? [n.path, shape(n.children)] : n.isMain ? [n.path, 'main'] : n.path));

describe('buildTree', () => {
  it('puts folders first, then files, A–Z ignoring case, and marks the main file', () => {
    const tree = buildTree(['b.typ', 'A.typ', 'ch/x.typ'], ['ch', 'empty'], 'A.typ');
    expect(tree.map(n => [n.name, n.kind])).toEqual([['ch', 'folder'], ['empty', 'folder'], ['A.typ', 'file'], ['b.typ', 'file']]);
    expect(tree[2].isMain).toBe(true);
    expect(tree[3].isMain).toBeUndefined();
    expect(shape(tree)).toEqual([['ch', ['ch/x.typ']], ['empty', []], ['A.typ', 'main'], 'b.typ']);
  });

  it('makes the folders a deep path implies, and names each node after its last segment', () => {
    const tree = buildTree(['a/b/c.typ', 'a/z.typ'], ['a/b/empty'], 'a/b/c.typ');
    expect(shape(tree)).toEqual([['a', [['a/b', [['a/b/empty', []], ['a/b/c.typ', 'main']]], 'a/z.typ']]]);
    expect(tree[0].children?.[0].name).toBe('b');
  });
});

describe('visibleRows', () => {
  const tree = buildTree(['main.typ', 'ch/a.typ', 'ch/sub/b.typ'], [], 'main.typ');

  it('hides the children of collapsed folders', () => {
    expect(visibleRows(tree, new Set()).map(r => [r.node.path, r.depth])).toEqual([['ch', 0], ['main.typ', 0]]);
    expect(visibleRows(tree, new Set(['ch'])).map(r => [r.node.path, r.depth])).toEqual([['ch', 0], ['ch/sub', 1], ['ch/a.typ', 1], ['main.typ', 0]]);
    expect(visibleRows(tree, new Set(['ch/sub'])).map(r => r.node.path)).toEqual(['ch', 'main.typ']);
    expect(visibleRows(tree, new Set(['ch', 'ch/sub'])).map(r => r.node.path)).toEqual(['ch', 'ch/sub', 'ch/sub/b.typ', 'ch/a.typ', 'main.typ']);
  });
});

describe('moveFocus', () => {
  const rows = ['a', 'b', 'c'].map(path => ({ node: { path, name: path, kind: 'file' as const } }));

  it('moves one row at a time and stays inside the bounds', () => {
    expect(moveFocus(rows, 'b', 'ArrowDown')).toBe('c');
    expect(moveFocus(rows, 'c', 'ArrowDown')).toBe('c');
    expect(moveFocus(rows, 'b', 'ArrowUp')).toBe('a');
    expect(moveFocus(rows, 'a', 'ArrowUp')).toBe('a');
    expect(moveFocus(rows, 'b', 'Home')).toBe('a');
    expect(moveFocus(rows, 'a', 'End')).toBe('c');
  });

  it('starts at the first row when the current one is gone', () => {
    expect(moveFocus(rows, 'gone', 'ArrowDown')).toBe('a');
    expect(moveFocus([], 'a', 'End')).toBe('a');
  });
});
