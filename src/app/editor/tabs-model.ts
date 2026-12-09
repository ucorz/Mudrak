// The editor's tabs (spec §7.1): the open files in the order they were opened, and the one shown.
// Pure, so the rules can be tested without a page.

export interface TabsState { open: string[]; active: string | null }

// Appends if new; activates.
export function openTab(s: TabsState, path: string): TabsState {
  return { open: s.open.includes(path) ? s.open : [...s.open, path], active: path };
}

// Closing the shown tab shows its right neighbour, else its left one, else nothing.
export function closeTab(s: TabsState, path: string): TabsState {
  const at = s.open.indexOf(path);
  if (at < 0) return s;
  const open = s.open.filter(p => p !== path);
  if (s.active !== path) return { open, active: s.active };
  return { open, active: open[at] ?? open[at - 1] ?? null };
}

export function renameTab(s: TabsState, from: string, to: string): TabsState {
  return { open: s.open.map(p => (p === from ? to : p)), active: s.active === from ? to : s.active };
}
