import { type Completion, CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { EditorState, type Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { describe, expect, it, vi } from 'vitest';
import { type CompletionDeps, typstCompletions } from './completions';

const files = ['main.typ', 'lib/util.typ', 'images/fig.svg', 'images/photo.png', 'refs.bib'];
const deps = (more: Partial<CompletionDeps> = {}): CompletionDeps => ({
  files: () => files,
  currentFile: () => 'main.typ',
  packageSpecs: () => Promise.resolve(['@preview/hello:0.1.0', '@preview/cetz:0.4.2', '@preview/hello:0.1.0']),
  ...more,
});
// The source's answer with the cursor at the end of `doc`.
async function complete(doc: string, d = deps(), explicit = false): Promise<CompletionResult | null> {
  const state = EditorState.create({ doc });
  return typstCompletions(d)(new CompletionContext(state, doc.length, explicit));
}
const labels = (r: CompletionResult | null) => r?.options.map(o => o.label) ?? null;

// Applies a snippet option the way the editor does, and returns the text and the first selected field.
function applySnippet(doc: string, option: Completion, from: number) {
  let state = EditorState.create({ doc });
  const apply = option.apply;
  if (typeof apply !== 'function') throw new Error('not a snippet');
  // A snippet needs only the state and dispatch of a view.
  const editor = { state, dispatch: (tr: Transaction) => { state = tr.state; } };
  apply(editor as unknown as EditorView, option, from, doc.length);
  const { from: a, to: b } = state.selection.main;
  return { text: state.doc.toString(), selected: state.sliceDoc(a, b) };
}

describe('typstCompletions', () => {
  it('offers image paths A-Z from where the path starts', async () => {
    const r = await complete('#image("');
    expect(r?.from).toBe(8);
    expect(labels(r)).toEqual(['images/fig.svg', 'images/photo.png']);
  });

  it('offers cached and used package specs once each, A-Z', async () => {
    const r = await complete('#import "@preview/');
    expect(r?.from).toBe(9);
    expect(labels(r)).toEqual(['@preview/cetz:0.4.2', '@preview/hello:0.1.0']);
  });

  it('offers Typst files and packages after import', async () => {
    expect(labels(await complete('#import "'))).toEqual(['@preview/cetz:0.4.2', '@preview/hello:0.1.0', 'lib/util.typ']);
    expect(labels(await complete('#import "li'))).toEqual(['lib/util.typ']);
  });

  it('still offers paths when the package list fails', async () => {
    expect(labels(await complete('#import "', deps({ packageSpecs: () => Promise.reject(new Error('blocked')) })))).toEqual(['lib/util.typ']);
  });

  // In a WebKit private window packages are kept as bytes, so each read of the list copies them all.
  it('reads the package list once for a burst of typing, and again later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      let reads = 0;
      const source = typstCompletions(deps({ packageSpecs: () => { reads += 1; return Promise.resolve(['@preview/cetz:0.4.2']); } }));
      const at = (doc: string) => source(new CompletionContext(EditorState.create({ doc }), doc.length, false));
      vi.setSystemTime(0);
      await at('#import "@preview/');
      vi.setSystemTime(4_000);
      expect(labels(await at('#import "@preview/c'))).toEqual(['@preview/cetz:0.4.2']);
      expect(reads).toBe(1);
      vi.setSystemTime(10_000);
      await at('#import "');
      expect(reads).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers nothing when no path matches', async () => {
    expect(await complete('#image("nothing')).toBeNull();
  });

  it('offers sym names with their glyphs from the symbol data (M4-T02)', async () => {
    const r = await complete('$ sym.arrow.');
    expect(r?.from).toBe(6);
    expect(r?.options.map(o => [o.label, o.detail])).toContainEqual(['arrow.r', '→']);
    expect(r?.options.every(o => o.label.startsWith('arrow.'))).toBe(true);
  });

  it('takes the symbol list it is given', async () => {
    const r = await complete('$ sym.ar', deps({ symbols: () => Promise.resolve([['arrow', '→'], ['arrow.l', '←'], ['beta', 'β']]) }));
    expect(r?.from).toBe(6);
    expect(r?.options.map(o => [o.label, o.detail])).toEqual([['arrow', '→'], ['arrow.l', '←']]);
  });

  it('offers snippets for a word that starts a line and a snippet name', async () => {
    const r = await complete('Intro\n  fig');
    expect(r?.from).toBe(8);
    expect(labels(r)).toEqual(['figure']);
    expect(labels(await complete('sh'))).toEqual(['show rule']);
  });

  it('replaces a typed # along with the word', async () => {
    expect((await complete('#fig'))?.from).toBe(0);
  });

  it('offers no snippet in running text, or with no word', async () => {
    expect(await complete('See the table')).toBeNull();
    expect(await complete('hello')).toBeNull();
    expect(await complete('')).toBeNull();
  });

  it('offers every snippet when asked on an empty line', async () => {
    expect(labels(await complete('', deps(), true))).toEqual(['heading', 'figure', 'table', 'equation', 'import', 'show rule']);
  });

  it('inserts the figure snippet with its first field selected', async () => {
    const r = await complete('fig');
    const option = r?.options[0];
    if (!option || !r) throw new Error('no figure snippet');
    expect(applySnippet('fig', option, r.from)).toEqual({ text: '#figure(\n  image("path"),\n  caption: [caption],\n) <label>', selected: 'path' });
  });

  it('inserts a two-column table with the column count selected first', async () => {
    const r = await complete('tab');
    const option = r?.options[0];
    if (!option || !r) throw new Error('no table snippet');
    expect(applySnippet('tab', option, r.from)).toEqual({ text: '#table(\n  columns: 2,\n  [a], [b],\n)', selected: '2' });
  });
});
