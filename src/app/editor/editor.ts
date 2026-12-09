import './editor.css';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import type { Diagnostic as LintDiagnostic } from '@codemirror/lint';
import { Compartment, EditorState, type Extension, type TransactionSpec } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { SETTINGS_KEYS } from '../../core/constants';
import type { Diagnostic } from '../../core/types';
import { registerCommand } from '../commands';
import { getJsonSetting, setJsonSetting } from '../settings';
import type { CompletionDeps } from './completions';
import { positionToOffset, toLintDiagnostics } from './lint';

// The Typst source editor (spec §9.1), CodeMirror 6. The core editor loads with the page; the
// language and everything that needs it come in a separate chunk (typst-lang.ts), so typing works
// at once, before that chunk or the engine has arrived.

// Each open file keeps its own EditorState, so its undo history survives tab switches (spec §7.1).
// `show` swaps the state in; `forget` drops a closed file's state; `rename` follows a moved file.
export interface EditorApi {
  setDoc(text: string): void; getDoc(): string; setDiagnostics(d: Diagnostic[]): void; goTo(line: number, col: number): void; focus(): void; setWrap(on: boolean): void;
  show(path: string, text: string): void; forget(path: string): void; rename(from: string, to: string): void;
  setReadOnly(on: boolean): void;   // another tab edits this project (spec §8.5)
}

type SetLint = (state: EditorState, diagnostics: readonly LintDiagnostic[]) => TransactionSpec;

// CodeMirror's colours come from the app's tokens, so the editor follows the light and dark themes.
const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--text-main)', backgroundColor: 'var(--card-background)', fontSize: '14px' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', lineHeight: '1.55' },
  '.cm-content': { caretColor: 'var(--text-main)', paddingBottom: '56px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text-main)' },
  '.cm-gutters': { backgroundColor: 'var(--card-background)', color: 'var(--text-muted)', borderRight: '1px solid var(--line)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--focus-ring) 7%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--focus-ring) 10%, transparent)', color: 'var(--text-main)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--focus-ring) 28%, transparent)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-matchingBracket': { backgroundColor: 'color-mix(in srgb, var(--focus-ring) 22%, transparent)' },
  '.cm-panels': { backgroundColor: 'var(--card-background-muted)', color: 'var(--text-main)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
  // The autocomplete list and lint tooltips follow the theme too (CodeMirror's own are light grey).
  '.cm-tooltip': { backgroundColor: 'var(--card-background)', color: 'var(--text-main)', border: '1px solid var(--border)' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'color-mix(in srgb, var(--focus-ring) 22%, var(--card-background))', color: 'var(--text-main)' },
  '.cm-completionDetail': { color: 'var(--text-muted)' },
  '.cm-tooltip-autocomplete ul li[aria-selected] .cm-completionDetail': { color: 'inherit' },   // muted is too faint on the tint
});

// The column is counted in code points, as the engine counts them in diagnostics.
const cursorOf = (state: EditorState) => {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  return { line: line.number, col: Array.from(line.text.slice(0, head - line.from)).length + 1 };
};

// The corner strip under the editor: the wrap switch, the symbol picker's button, and the History
// clock when `onHistory` is given.
function cornerStrip(el: HTMLElement, onToggle: (on: boolean) => void, onSymbols: () => void, onHistory?: () => void): { input: HTMLInputElement; symbols: HTMLButtonElement } {
  const strip = document.createElement('div');
  strip.className = 'corner-strip editor-corner';
  strip.innerHTML =
    '<label class="control-pill-toggle switch-toggle" data-testid="wrap-toggle">' +
    '<input class="visually-hidden" type="checkbox" role="switch" />' +
    '<span class="switch-track" aria-hidden="true"></span><span>Wrap text</span></label>';
  const symbols = document.createElement('button');
  symbols.type = 'button';
  symbols.className = 'icon-toggle symbols-toggle';
  symbols.setAttribute('aria-label', 'Insert symbol');
  symbols.title = 'Insert symbol';
  symbols.innerHTML = '<span aria-hidden="true">Ω</span>';
  symbols.addEventListener('click', onSymbols);
  strip.prepend(symbols);
  if (onHistory) {
    const clock = document.createElement('button');
    clock.type = 'button';
    clock.className = 'icon-toggle history-toggle';
    clock.setAttribute('aria-label', 'History');
    clock.title = 'History';
    clock.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    clock.addEventListener('click', onHistory);
    strip.prepend(clock);
  }
  el.after(strip);
  const input = strip.querySelector('input') as HTMLInputElement;
  input.addEventListener('change', () => onToggle(input.checked));
  return { input, symbols };
}

// `onImage` saves an image pasted or dropped into the editor and returns the text to insert (spec
// §7.2), or null when the file isn't an image it takes. `complete` turns on autocomplete (M4-T01).
export function createEditor(el: HTMLElement, opts: { doc: string; path?: string; onChange(text: string): void; onCursor(line: number, col: number): void; onImage?(file: File): Promise<string | null>; onHistory?(): void; onDropFiles?(dt: DataTransfer): void; complete?: CompletionDeps }): EditorApi {
  const wrap = new Compartment();
  const language = new Compartment();
  const completion = new Compartment();
  const readOnly = new Compartment();
  let readOnlyOn = false;
  let programmatic = false;
  let setLint: SetLint | null = null;
  let diagnostics: Diagnostic[] = [];

  let wrapOn = getJsonSetting<unknown>(SETTINGS_KEYS.wrap, true) !== false;
  let typstLanguage: Extension = [];
  let typstCompletion: Extension = [];
  const states = new Map<string, EditorState>();
  let current = opts.path ?? '';
  let currentClosed = false;   // the shown file's tab was closed: its state isn't kept
  el.replaceChildren();
  const extensions: Extension[] = [
    lineNumbers(),
    highlightActiveLineGutter(),
    history(),
    drawSelection(),
    highlightActiveLine(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    wrap.of(wrapOn ? EditorView.lineWrapping : []),
    language.of([]),
    completion.of([]),
    readOnly.of(EditorState.readOnly.of(false)),
    theme,
    // An explicit tabindex: axe doesn't count a contenteditable as focusable, so without it the
    // scrolling editor is reported as a scroll region keyboard users can't reach.
    EditorView.contentAttributes.of({ 'aria-label': 'Typst source', 'data-testid': 'editor', tabindex: '0' }),
    EditorView.domEventHandlers({
      paste: (e, v) => insertImage(e.clipboardData?.files, () => v.state.selection.main.head, e),
      drop: (e, v) => insertImage(e.dataTransfer?.files, () => v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head, e) || otherFiles(e),
    }),
    EditorView.updateListener.of(update => {
      if (update.docChanged && !programmatic) opts.onChange(update.state.doc.toString());
      if (update.docChanged || update.selectionSet) {
        const { line, col } = cursorOf(update.state);
        opts.onCursor(line, col);
      }
    }),
  ];
  const view = new EditorView({ parent: el, state: EditorState.create({ doc: opts.doc, extensions }) });

  // Other dropped files are an import, as the drop target says (review M2-R), never text. CodeMirror
  // cancels an event a handler takes, so the files are handed over here; a read-only tab has no
  // `onDropFiles`, and the drop does nothing.
  function otherFiles(e: DragEvent): boolean {
    const dt = e.dataTransfer;
    if (!dt || dt.files.length === 0) return false;
    opts.onDropFiles?.(dt);
    return true;
  }

  // The first image file is saved and its #image(…) goes where it was pasted or dropped; other
  // pastes and drops are CodeMirror's.
  function insertImage(files: FileList | undefined, at: () => number, e: Event): boolean {
    const image = [...(files ?? [])].find(f => f.type.startsWith('image/'));
    if (!image || !opts.onImage || view.state.readOnly) return false;
    e.preventDefault();
    const pos = at();
    void opts.onImage(image).then(text => {
      if (text) view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length } });
    }, () => undefined);
    return true;
  }

  const applyLint = () => {
    if (setLint) view.dispatch(setLint(view.state, toLintDiagnostics(view.state.doc, diagnostics)));
  };
  // If the chunk can't load (offline before it was ever cached), the editor stays plain text.
  import('./typst-lang').then(m => {
    typstLanguage = m.typstExtensions();
    view.dispatch({ effects: language.reconfigure(typstLanguage) });
    setLint = m.setDiagnostics;
    applyLint();
  }, () => undefined);
  // Autocomplete comes in its own chunk, after the editor, like the language.
  const deps = opts.complete;
  if (deps) import('./completions').then(m => {
    typstCompletion = m.typstAutocomplete(deps);
    view.dispatch({ effects: completion.reconfigure(typstCompletion) });
  }, () => undefined);

  // The symbol picker (M4-T02) and its data are lazy chunks. The chosen name goes in as `sym.<name>`
  // or `#sym.<name>`, as the text before the cursor needs, and the editor takes the focus back.
  const openSymbols = () => void Promise.all([import('../dialogs/symbols'), import('./symbol-insert')]).then(([picker, insert]) => picker.openSymbolPicker(name => {
    const { from, to } = view.state.selection.main;
    const line = view.state.doc.lineAt(from);
    const text = insert.symbolInsertText(line.text.slice(0, from - line.from), name);
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, scrollIntoView: true, userEvent: 'input' });
    view.focus();
  }), () => undefined);
  const corner = cornerStrip(el, on => api.setWrap(on), openSymbols, opts.onHistory);
  registerCommand({ id: 'insert-symbol', title: 'Insert symbol…', run: () => { if (!readOnlyOn) openSymbols(); } });
  const toggle = corner.input;
  toggle.checked = wrapOn;

  const api: EditorApi = {
    setDoc(text) {
      programmatic = true;
      try {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
      } finally {
        programmatic = false;
      }
    },
    getDoc: () => view.state.doc.toString(),
    setDiagnostics(d) {
      diagnostics = d;
      applyLint();
    },
    goTo(line, col) {
      const at = positionToOffset(view.state.doc, line, col);
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) });
      view.focus();
    },
    focus: () => view.focus(),
    setWrap(on) {
      wrapOn = on;
      view.dispatch({ effects: wrap.reconfigure(on ? EditorView.lineWrapping : []) });
      toggle.checked = on;
      setJsonSetting(SETTINGS_KEYS.wrap, on);
    },
    show(path, text) {
      if (path !== current) {
        if (!currentClosed) states.set(current, view.state);
        currentClosed = false;
        const kept = states.get(path);
        states.delete(path);
        view.setState(kept ?? EditorState.create({ doc: text, extensions }));
        current = path;
        // A state made or kept while another file was shown catches up with the wrap setting, the
        // language and autocomplete, which may have loaded since.
        view.dispatch({ effects: [wrap.reconfigure(wrapOn ? EditorView.lineWrapping : []), language.reconfigure(typstLanguage), completion.reconfigure(typstCompletion), readOnly.reconfigure(EditorState.readOnly.of(readOnlyOn))] });
        const { line, col } = cursorOf(view.state);
        opts.onCursor(line, col);
      }
      // The file changed while its tab was in the background (an import replaced it, say).
      if (view.state.doc.toString() !== text) api.setDoc(text);
    },
    forget(path) {
      states.delete(path);
      if (path === current) currentClosed = true;
    },
    setReadOnly(on) {
      readOnlyOn = on;
      corner.symbols.disabled = on;
      view.dispatch({ effects: readOnly.reconfigure(EditorState.readOnly.of(on)) });
    },
    rename(from, to) {
      if (current === from) current = to;
      const kept = states.get(from);
      if (!kept) return;
      states.delete(from);
      states.set(to, kept);
    },
  };
  const { line, col } = cursorOf(view.state);
  opts.onCursor(line, col);
  return api;
}
