import './explorer.css';
import type { ProjectId } from '../../core/types';
import { dirname } from '../../core/paths';
import type { ProjectStore } from '../../storage/project-store';
import { mountProjectSwitcher, type SwitcherAction } from './project-switcher';
import { mountTree } from './tree';
import { buildTree, visibleRows } from './tree-model';

// The Explorer card (spec §10): the project switcher, the segmented `Files | Outline | Sync`
// toggle (gati-chitra's editor-tabs pill), and the file tree. Outline and Sync stay empty until
// M4 and M5. The header icons arrive with M2-T07, M2-T08 and M2-T10.

export interface ExplorerApi {
  show(files: string[], folders: string[], mainFile: string): void;
  select(path: string | null): void;
  switcher: { refresh(): Promise<void>; addAction(a: SwitcherAction): void } | null;
}

const SVG = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MODES = [
  { id: 'files', label: 'Files', icon: SVG('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>') },
  { id: 'outline', label: 'Outline', icon: SVG('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>') },
  { id: 'sync', label: 'Sync', icon: SVG('<path d="M21 12a9 9 0 0 1-15.5 6.2M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 4v5h-5M3 20v-5h5"/>') },
];
const LATER: Record<string, string> = { outline: 'The outline arrives in a later version.', sync: 'Google Drive sync arrives in a later version.' };

export function mountExplorer(el: HTMLElement, opts: { projectName: string; store: ProjectStore | null; onOpen(path: string): void; onSwitch(id: ProjectId): void; actions: SwitcherAction[] }): ExplorerApi {
  el.innerHTML =
    '<div class="explorer">' +
    '<div class="explorer-switcher"></div>' +
    '<div class="explorer-modes" role="tablist" aria-label="Explorer views">' +
    MODES.map((m, i) => `<button type="button" class="explorer-mode" role="tab" id="explorer-mode-${m.id}" data-testid="explorer-mode-${m.id}" aria-controls="explorer-pane-${m.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${m.icon}<span class="explorer-mode-label">${m.label}</span></button>`).join('') +
    '</div>' +
    MODES.map((m, i) => `<div class="explorer-pane" id="explorer-pane-${m.id}" role="tabpanel" aria-labelledby="explorer-mode-${m.id}"${i === 0 ? '' : ' hidden'}>${LATER[m.id] ? `<p class="explorer-later">${LATER[m.id]}</p>` : ''}</div>`).join('') +
    '</div>';
  const host = el.querySelector<HTMLElement>('.explorer-switcher');
  const filesPane = el.querySelector<HTMLElement>('#explorer-pane-files');
  const tabs = [...el.querySelectorAll<HTMLButtonElement>('.explorer-mode')];
  if (!host || !filesPane) throw new Error('The Explorer could not be built.');

  // Without storage there is one unsaved project, so the switcher is just its name.
  let switcher: ExplorerApi['switcher'] = null;
  if (opts.store) {
    switcher = mountProjectSwitcher(host, opts.store, { onSwitch: opts.onSwitch, actions: opts.actions });
    void switcher.refresh();
  } else {
    const label = document.createElement('p');
    label.className = 'switcher-static';
    label.textContent = opts.projectName;
    host.append(label);
  }

  const selectMode = (index: number, focus: boolean) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      const pane = el.querySelector<HTMLElement>(`#${tab.getAttribute('aria-controls') ?? ''}`);
      if (pane) pane.hidden = i !== index;
    });
    if (focus) tabs[index]?.focus();
  };
  tabs.forEach((tab, i) => tab.addEventListener('click', () => selectMode(i, false)));
  el.querySelector('.explorer-modes')?.addEventListener('keydown', e => {
    const { key } = e as KeyboardEvent;
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
    const to = key === 'Home' ? 0 : key === 'End' ? tabs.length - 1 : key === 'ArrowRight' ? (at + 1) % tabs.length : key === 'ArrowLeft' ? (at - 1 + tabs.length) % tabs.length : -1;
    if (to < 0) return;
    e.preventDefault();
    selectMode(to, true);
  });

  let files: string[] = [];
  let folders: string[] = [];
  let mainFile = '';
  let selected: string | null = null;
  const expanded = new Set<string>();
  const render = () => tree.render(visibleRows(buildTree(files, folders, mainFile), expanded), selected);
  const tree = mountTree(filesPane, {
    onOpen: opts.onOpen,
    onToggle(path) {
      if (expanded.has(path)) expanded.delete(path);
      else expanded.add(path);
      render();
    },
    // The context menu (rename, delete, set as main file) comes with M2-T07.
    onContextMenu: () => undefined,
  });

  return {
    show(nextFiles, nextFolders, nextMain) {
      [files, folders, mainFile] = [nextFiles, nextFolders, nextMain];
      render();
    },
    // The open file is selected, and the folders around it are opened so it can be seen.
    select(path) {
      selected = path;
      for (let dir = path ? dirname(path) : ''; dir !== ''; dir = dirname(dir)) expanded.add(dir);
      render();
    },
    switcher,
  };
}
