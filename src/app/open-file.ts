import type { TabsApi } from './editor/tabs';

// Opening a project file at a place: Outline headings (M4-T03), find-in-project hits and quick open
// (M4-T04), and compile errors (M6-U1). On a phone the editor panel comes forward first, or the file
// would open behind the panel in view and the tap would seem to do nothing (M6-U2). The cursor moves
// only when the tab shows the file as text: an image opens in the viewer with no cursor to move.

export interface FileOpenerDeps {
  tabs(): Pick<TabsApi, 'open' | 'active'> | null;
  openPath(): string;   // the session's open text file
  goTo(line: number, col: number): void;
  focus(): void;
  showEditor(): void;
  phone(): boolean;     // the one-panel layout
  focusTab(): void;     // the active file's tab
}

export function createFileOpener(d: FileOpenerDeps): (path: string, line?: number, col?: number) => Promise<void> {
  return async (path, line, col = 1) => {
    const tabs = d.tabs();
    if (!tabs) return;
    await tabs.open(path);
    d.showEditor();
    const text = tabs.active() === d.openPath();
    if (text && line) d.goTo(line, col);
    // On a phone the editor's focus would raise the on-screen keyboard just to read a file, and the
    // tapped tree item is now behind the editor panel, so the file's tab takes focus (review of M6-U2).
    else if (d.phone()) d.focusTab();
    else if (text) d.focus();
  };
}
