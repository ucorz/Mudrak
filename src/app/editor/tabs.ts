import { basename } from '../../core/paths';
import type { Session } from '../session';
import type { EditorApi } from './editor';
import { closeTab, openTab, renameTab, type TabsState } from './tabs-model';
import { isImagePath, showBinaryInfo, showImage } from './viewers';

// The editor's tabs (spec §7.1): a text file opens in CodeMirror with its own state, an image in the
// image viewer, any other binary as its size and type with Download. Opening or closing a tab saves
// the last keystrokes first. Middle-click, the ×, or Delete on the focused tab closes it; the arrow
// keys move between tabs.

export interface TabsApi {
  open(path: string): Promise<void>;
  close(path: string): Promise<void>;
  active(): string | null;
  showText(path: string): void;                                   // the session moved the editor to another file
  sync(files: string[], moved?: { from: string; to: string }): void; // after a file action
}

export interface TabsDeps {
  editor: EditorApi; session: Session;
  readBinary(path: string): Promise<Blob | null>;
  flush(): Promise<void>;
  download(blob: Blob, filename: string): void;
  shown(path: string, text: string | null): void;                 // null: a viewer is showing
}

const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

export function mountTabs(strip: HTMLElement, editorHost: HTMLElement, deps: TabsDeps): TabsApi {
  const { editor, session } = deps;
  const viewerHost = document.createElement('div');
  viewerHost.className = 'editor-host viewer-host';
  viewerHost.hidden = true;
  editorHost.after(viewerHost);
  strip.setAttribute('role', 'tablist');
  strip.setAttribute('aria-label', 'Open files');

  const first = session.openPath();
  let state: TabsState = { open: first ? [first] : [], active: first || null };
  const svgAsText = new Set<string>();      // SVGs whose source is open in the editor
  let takeDown: (() => void) | null = null; // the image viewer's cleanup
  let shownToken = 0;

  const isEditable = (path: string) => session.text(path) !== undefined && (!isImagePath(path) || svgAsText.has(path));

  function render(): void {
    strip.replaceChildren(...state.open.map(path => {
      const item = document.createElement('div');
      item.className = 'editor-tab-item';
      item.setAttribute('role', 'presentation');
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'editor-tab';
      tab.dataset.testid = 'editor-tab';
      tab.dataset.path = path;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(path === state.active));
      tab.tabIndex = path === state.active ? 0 : -1;
      tab.title = path;
      tab.textContent = basename(path);
      tab.addEventListener('click', () => void api.open(path));
      // Middle-click closes; preventing its mousedown stops the browser's autoscroll, and preventing
      // its mouseup stops Linux browsers pasting the primary selection into the editor.
      tab.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
      tab.addEventListener('mouseup', e => {
        if (e.button !== 1) return;
        e.preventDefault();
        void api.close(path);
      });
      tab.addEventListener('keydown', e => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0 && e.key !== 'Delete') return;
        e.preventDefault();
        // After Delete the keyboard focus goes to the tab shown next (review M2-R).
        if (e.key === 'Delete') return void api.close(path).then(() => strip.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
        const next = state.open[(state.open.indexOf(path) + step + state.open.length) % state.open.length];
        void api.open(next).then(() => strip.querySelector<HTMLElement>(`[data-path="${CSS.escape(next)}"]`)?.focus());
      });
      // A tablist may hold only tabs, so the close button is for the mouse: hidden from assistive
      // technology and out of the tab order. The keyboard closes the focused tab with Delete.
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'editor-tab-close';
      close.tabIndex = -1;
      close.setAttribute('aria-hidden', 'true');
      close.title = `Close ${basename(path)}`;
      close.textContent = '×';
      close.addEventListener('click', () => void api.close(path));
      item.append(tab, close);
      return item;
    }));
  }

  // Shows the active tab. A binary is read from the store, so a later switch wins over a slow read.
  async function display(): Promise<void> {
    const token = ++shownToken;
    takeDown?.();
    takeDown = null;
    const path = state.active;
    if (path && isEditable(path)) {
      session.open(path);
      editor.show(path, session.text(path) ?? '');
      editorHost.hidden = false;
      viewerHost.hidden = true;
      deps.shown(path, session.text(path) ?? '');
      return;
    }
    editorHost.hidden = true;
    viewerHost.hidden = false;
    viewerHost.replaceChildren();
    if (!path) {
      viewerHost.textContent = 'No file is open. Choose one in the Explorer.';
      return;
    }
    const text = session.text(path);
    const content = text !== undefined ? new Blob([text]) : await deps.readBinary(path);
    if (token !== shownToken || !content) return;
    if (isImagePath(path)) {
      takeDown = showImage(viewerHost, path, content, text === undefined ? {} : { editSource: () => { svgAsText.add(path); void display(); } });
    } else {
      showBinaryInfo(viewerHost, path, content, () => deps.download(new Blob([content], { type: 'application/octet-stream' }), basename(path)));
    }
    deps.shown(path, null);
  }

  const api: TabsApi = {
    async open(path) {
      await deps.flush();
      state = openTab(state, path);
      render();
      await display();
    },
    async close(path) {
      await deps.flush();
      const wasActive = state.active === path;
      state = closeTab(state, path);
      editor.forget(path);
      svgAsText.delete(path);
      render();
      if (wasActive) await display();
    },
    active: () => state.active,
    showText(path) {
      if (!path) return;
      state = openTab(state, path);
      render();
      void display();
    },
    sync(files, moved) {
      const before = state.active;
      if (moved) {
        for (const path of state.open.filter(p => under(p, moved.from))) {
          const to = `${moved.to}${path.slice(moved.from.length)}`;
          state = renameTab(state, path, to);
          editor.rename(path, to);
          if (svgAsText.delete(path)) svgAsText.add(to);
        }
      }
      const exists = new Set(files);
      for (const path of state.open.filter(p => !exists.has(p))) {
        state = closeTab(state, path);
        editor.forget(path);
        svgAsText.delete(path);
      }
      render();
      // The shown file went away (deleted, or a binary that was replaced): show what is active now.
      // Otherwise the editor follows a change to the shown file in the store, such as an import that
      // replaced it (review M2-R); the session has saved the last keystrokes before reading it.
      if (state.active !== before && !(moved && before && under(before, moved.from))) void display();
      else if (state.active && isEditable(state.active)) editor.show(state.active, session.text(state.active) ?? '');
    },
  };
  render();
  // A project with no text file to show (no .typ file at all) starts with the empty state, not an
  // editable blank editor whose text would have nowhere to go.
  if (!first) void display();
  return api;
}
