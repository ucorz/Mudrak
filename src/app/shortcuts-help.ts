// The Help dialog's table (M4-T05): every row of spec §9.6, then the keys other M4 features brought
// (completion from M4-T01, Present mode from M4-T07). "Mod" is Ctrl on Windows and Linux, Cmd on macOS.
export const SHORTCUT_HELP: readonly { keys: string; action: string }[] = [
  { keys: 'Mod+S', action: 'Save now, compile, queue sync' },
  { keys: 'Mod+Shift+E', action: 'Export PDF' },
  { keys: 'Mod+P', action: 'Quick open' },
  { keys: 'Mod+Shift+F', action: 'Find in project' },
  { keys: 'Mod+Shift+P, F1', action: 'Command palette' },
  { keys: 'Mod+F / Mod+H', action: 'Find / Replace' },
  { keys: 'Mod+/', action: 'Toggle comment' },
  { keys: 'Mod+B / Mod+I', action: 'Wrap selection in *…* / _…_' },
  { keys: 'Mod+Enter', action: 'Compile now' },
  { keys: 'Mod+\\', action: 'Toggle Explorer' },
  { keys: 'Alt/Option+Shift+F', action: 'Format document' },
  { keys: 'F2', action: 'Rename (tree focus)' },
  { keys: '?', action: 'Help and shortcuts (when not typing)' },
  { keys: 'Ctrl+Space (macOS also Option+` or Option+I)', action: 'Show completions' },
  { keys: 'Arrows, Space, PageUp/PageDown, Home/End', action: 'Move between pages in Present mode' },
  { keys: 'Esc', action: 'Close Present mode or a dialog' },
];
