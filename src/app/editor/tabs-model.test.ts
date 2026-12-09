import { describe, expect, it } from 'vitest';
import { closeTab, openTab, renameTab, type TabsState } from './tabs-model';

// Editor tabs (spec §7.1): which files are open, in order, and which one is shown.
const state = (open: string[], active: string | null): TabsState => ({ open, active });

describe('openTab', () => {
  it('appends a new tab and activates it', () => {
    expect(openTab(state(['a'], 'a'), 'b')).toEqual(state(['a', 'b'], 'b'));
  });
  it('activates a tab that is already open without moving it', () => {
    expect(openTab(state(['a', 'b', 'c'], 'c'), 'a')).toEqual(state(['a', 'b', 'c'], 'a'));
  });
});

describe('closeTab', () => {
  it('activates the right neighbour of the active tab', () => {
    expect(closeTab(state(['a', 'b', 'c'], 'b'), 'b')).toEqual(state(['a', 'c'], 'c'));
  });
  it('activates the left neighbour when there is none on the right', () => {
    expect(closeTab(state(['a', 'b', 'c'], 'c'), 'c')).toEqual(state(['a', 'b'], 'b'));
  });
  it('leaves nothing active when the last tab closes', () => {
    expect(closeTab(state(['a'], 'a'), 'a')).toEqual(state([], null));
  });
  it('keeps the active tab when another one closes', () => {
    expect(closeTab(state(['a', 'b', 'c'], 'a'), 'c')).toEqual(state(['a', 'b'], 'a'));
  });
  it('ignores a path that is not open', () => {
    expect(closeTab(state(['a'], 'a'), 'x')).toEqual(state(['a'], 'a'));
  });
});

describe('renameTab', () => {
  it('keeps the order and follows the active tab', () => {
    expect(renameTab(state(['a', 'b', 'c'], 'b'), 'b', 'z')).toEqual(state(['a', 'z', 'c'], 'z'));
  });
  it('leaves other tabs alone', () => {
    expect(renameTab(state(['a', 'b'], 'a'), 'b', 'z')).toEqual(state(['a', 'z'], 'a'));
  });
});
