import './explorer.css';
import type { Project, ProjectId } from '../../core/types';
import { basename, dirname, extname } from '../../core/paths';
import type { ProjectStore } from '../../storage/project-store';
import type { FileActions } from './actions';
import { registerCommand } from '../commands';
import { openMenu, type MenuItem } from './context-menu';
import type { OutlineSource } from './outline-view';
import { mountProjectSwitcher, type SwitcherAction } from './project-switcher';
import { mountTree } from './tree';
import { buildTree, visibleRows } from './tree-model';

// The Explorer card (spec §10): the project switcher, the segmented `Files | Outline | Sync`
// toggle (gati-chitra's editor-tabs pill), the New file and New folder buttons, and the file tree
// with its context menu, name fields and drag-to-move (M2-T07), the Outline (M4-T03) and the Sync tab,
// mounted on its first view (M5-T04). Import and Templates arrive with M2-T08 and M2-T10.

export interface ExplorerApi {
  show(files: string[], folders: string[], mainFile: string): void;
  select(path: string | null): void;
  folder(): string;   // where imported files go: the open file's folder
  refreshOutline(): void;   // after a compile: the Outline, if it shows, reads the texts again
  switcher: { refresh(): Promise<void>; addAction(a: SwitcherAction): void } | null;
}

const SVG = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MODES = [
  { id: 'files', label: 'Files', icon: SVG('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>') },
  { id: 'outline', label: 'Outline', icon: SVG('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>') },
  { id: 'sync', label: 'Sync', icon: SVG('<path d="M21 12a9 9 0 0 1-15.5 6.2M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 4v5h-5M3 20v-5h5"/>') },
];
const LATER: Record<string, string> = { sync: 'Google Drive sync arrives in a later version.' };

const button = (id: string, label: string, icon: string) =>
  `<button type="button" class="icon-btn action-btn" data-testid="${id}">${SVG(icon)}<span class="action-label">${label}</span></button>`;

export function mountExplorer(el: HTMLElement, opts: { projectName: string; projectId?: ProjectId | null; store: ProjectStore | null; onOpen(path: string): void; onSwitch(id: ProjectId): void; actions: SwitcherAction[]; fileActions: FileActions | null; importMenu: MenuItem[]; projectMenu: MenuItem[]; onTemplates?(): void; openFolder?(): void; badge?(p: Project): Promise<string | null>; outline?: OutlineSource; sync?(pane: HTMLElement): void }): ExplorerApi {
  const fileOps = opts.fileActions;
  // A live local folder (M4-T09) is opened from the Import menu, where the browser can (Chromium).
  const importMenu = opts.openFolder ? [...opts.importMenu, { label: 'Open folder (live)…', testid: 'menu-open-folder', run: opts.openFolder }] : opts.importMenu;
  el.innerHTML =
    '<div class="explorer">' +
    '<div class="explorer-switcher"><div class="switcher-host"></div>' +
    (fileOps ? `<button type="button" class="icon-btn project-more" aria-label="Project actions" aria-haspopup="menu">${SVG('<path d="M5 12h.01M12 12h.01M19 12h.01"/>')}</button>` : '') +
    '</div>' +
    '<div class="explorer-bar"><div class="explorer-modes" role="tablist" aria-label="Explorer views">' +
    MODES.map((m, i) => `<button type="button" class="explorer-mode" role="tab" id="explorer-mode-${m.id}" data-testid="explorer-mode-${m.id}" aria-controls="explorer-pane-${m.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${m.icon}<span class="explorer-mode-label">${m.label}</span></button>`).join('') +
    '</div>' +
    (fileOps ? '<div class="explorer-actions" role="group" aria-label="Files">' +
      button('btn-new-file', 'New file', '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>') +
      button('btn-new-folder', 'New folder', '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/>') +
      // An arrow up out of a tray ("upload"), so Import doesn't look like Export or Install (M6-U5).
      (importMenu.length ? button('btn-import', 'Import', '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>') : '') +
      (opts.onTemplates ? button('btn-templates', 'Templates', '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>') : '') +
      '</div>' : '') +
    '</div>' +
    MODES.map((m, i) => `<div class="explorer-pane" id="explorer-pane-${m.id}" role="tabpanel" aria-labelledby="explorer-mode-${m.id}"${i === 0 ? '' : ' hidden'}>${LATER[m.id] && !(m.id === 'sync' && opts.sync) ? `<p class="explorer-later">${LATER[m.id]}</p>` : ''}</div>`).join('') +
    '</div>';
  const host = el.querySelector<HTMLElement>('.switcher-host');
  const filesPane = el.querySelector<HTMLElement>('#explorer-pane-files');
  const tabs = [...el.querySelectorAll<HTMLButtonElement>('.explorer-mode')];
  if (!host || !filesPane) throw new Error('The Explorer could not be built.');

  // Without storage there is one unsaved project, so the switcher is just its name.
  let switcher: ExplorerApi['switcher'] = null;
  if (opts.store) {
    switcher = mountProjectSwitcher(host, opts.store, { currentId: opts.projectId ?? null, name: opts.projectName, onSwitch: opts.onSwitch, actions: opts.actions, ...(opts.badge ? { badge: opts.badge } : {}) });
    void switcher.refresh();
  } else {
    const label = document.createElement('p');
    label.className = 'switcher-static';
    label.textContent = opts.projectName;
    host.append(label);
  }

  // The Outline loads on first view (M4-T03); while it shows, each compile rebuilds it.
  const outlinePane = el.querySelector<HTMLElement>('#explorer-pane-outline');
  let outline: Promise<{ refresh(): void }> | null = null;
  const refreshOutline = () => {
    const source = opts.outline;
    if (!source || !outlinePane || outlinePane.hidden) return;
    outline ??= import('./outline-view').then(m => m.mountOutline(outlinePane, source));
    outline.then(o => o.refresh(), () => { outline = null; });
  };

  let syncMounted = false;
  const selectMode = (index: number, focus: boolean) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      const pane = el.querySelector<HTMLElement>(`#${tab.getAttribute('aria-controls') ?? ''}`);
      if (pane) pane.hidden = i !== index;
    });
    if (focus) tabs[index]?.focus();
    refreshOutline();
    const syncPane = el.querySelector<HTMLElement>('#explorer-pane-sync');
    if (opts.sync && syncPane && !syncPane.hidden && !syncMounted) {
      syncMounted = true;
      opts.sync(syncPane);
    }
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
    onContextMenu: (path, x, y) => (fileOps ? openMenu({ x, y }, menuFor(path), { label: `Actions for ${basename(path)}`, returnFocus: el.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`) }) : undefined),
    onRename: path => startRename(path),
    onDelete: path => void fileOps?.remove(path),
    onMove: (path, folder) => void fileOps?.move(path, folder),
  });

  // A name field for a new file or folder, first inside `parent` (which opens).
  const startNew = (parent: string, kind: 'file' | 'folder') => {
    if (!fileOps) return;
    if (parent !== '') expanded.add(parent);
    render();
    tree.edit({
      parent, kind, label: kind === 'file' ? 'New file name' : 'New folder name', initial: '',
      done: async name => (name === null || name === '' ? true : kind === 'file' ? fileOps.newFile(parent, name) : fileOps.newFolder(parent, name)),
    });
  };
  const startRename = (path: string) => {
    if (!fileOps) return;
    tree.edit({ path, label: 'Rename', initial: basename(path), done: async name => (name === null || name === basename(path) ? true : fileOps.rename(path, name)) });
  };
  const menuFor = (path: string): MenuItem[] => {
    if (!fileOps) return [];
    const isFile = files.includes(path);
    return [
      ...(isFile ? [] : [{ label: 'New file', run: () => startNew(path, 'file') }, { label: 'New folder', run: () => startNew(path, 'folder') }]),
      { label: 'Rename', run: () => startRename(path) },
      { label: 'Duplicate', run: () => void fileOps.duplicate(path) },
      ...(isFile ? [{ label: 'Download', run: () => void fileOps.download(path) }] : []),
      ...(isFile && extname(path) === 'typ' && path !== mainFile ? [{ label: 'Set as main file', run: () => void fileOps.setMain(path) }] : []),
      { label: 'Delete', run: () => void fileOps.remove(path) },
    ];
  };
  el.querySelector('[data-testid="btn-new-file"]')?.addEventListener('click', () => startNew('', 'file'));
  el.querySelector('[data-testid="btn-new-folder"]')?.addEventListener('click', () => startNew('', 'folder'));
  // From the palette (M4-T04) the name field needs the Files view, so it comes forward first.
  if (fileOps) {
    registerCommand({ id: 'new-file', title: 'New file', run: () => { selectMode(0, false); startNew('', 'file'); } });
    registerCommand({ id: 'new-folder', title: 'New folder', run: () => { selectMode(0, false); startNew('', 'folder'); } });
  }
  el.querySelector('[data-testid="btn-templates"]')?.addEventListener('click', () => opts.onTemplates?.());
  const importButton = el.querySelector<HTMLElement>('[data-testid="btn-import"]');
  importButton?.setAttribute('aria-haspopup', 'menu');
  importButton?.addEventListener('click', () => {
    const box = importButton.getBoundingClientRect();
    openMenu({ x: box.left, y: box.bottom + 4 }, importMenu, { label: 'Import', returnFocus: importButton });
  });

  // The project's own actions, beside the switcher. Rename puts a name field in the switcher's place.
  const projectMore = el.querySelector<HTMLElement>('.project-more');
  const renameProject = () => {
    const shown = host.querySelector<HTMLElement>('.project-switcher');
    if (!fileOps || !shown) return;
    const input = document.createElement('input');
    input.className = 'tree-input project-name-input';
    input.setAttribute('aria-label', 'Project name');
    input.value = host.querySelector('.switcher-name')?.textContent ?? '';
    shown.hidden = true;
    host.append(input);
    const finish = () => {
      input.remove();
      shown.hidden = false;
      projectMore?.focus();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') finish();
      if (e.key !== 'Enter') return;
      void fileOps.renameProject(input.value).then(async ok => {
        if (!ok) return;
        await switcher?.refresh();
        finish();
      });
    });
    input.addEventListener('blur', () => { if (input.isConnected) finish(); });
    input.focus();
    input.select();
  };
  projectMore?.addEventListener('click', () => {
    if (!fileOps || !projectMore) return;
    const box = projectMore.getBoundingClientRect();
    openMenu({ x: box.left, y: box.bottom + 4 }, [
      { label: 'Rename project', run: renameProject },
      { label: 'Duplicate project', run: () => void fileOps.duplicateProject() },
      ...opts.projectMenu,
      { label: 'Delete project', run: () => void fileOps.deleteProject() },
    ], { label: 'Project actions', returnFocus: projectMore });
  });

  return {
    show(nextFiles, nextFolders, nextMain) {
      [files, folders, mainFile] = [nextFiles, nextFolders, nextMain];
      render();
    },
    // The open file is selected, and the folders around it are opened so it can be seen.
    folder: () => (selected ? dirname(selected) : ''),
    refreshOutline,
    select(path) {
      selected = path;
      for (let dir = path ? dirname(path) : ''; dir !== ''; dir = dirname(dir)) expanded.add(dir);
      render();
    },
    switcher,
  };
}
