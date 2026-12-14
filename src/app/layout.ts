import { LAYOUT, SETTINGS_KEYS } from '../core/constants';
import { DEFAULT_LAYOUT, parseLayout, serializeLayout, type LayoutState } from './layout-math';
import { getSetting, setSetting } from './settings';
import { setupSplitter } from './splitter';

export type Panel = 'files' | 'editor' | 'preview';
export interface LayoutApi {
  explorer: HTMLElement; editor: HTMLElement; preview: HTMLElement; status: HTMLElement;
  dock: HTMLElement; dockMessage: HTMLElement; dockActions: HTMLElement;
  showPanel(p: Panel): void; toggleExplorer(): void;
}

const PANELS: Panel[] = ['files', 'editor', 'preview'];
const CARD_ID: Record<Panel, string> = { files: 'card-explorer', editor: 'card-editor', preview: 'card-preview' };
const PANEL_NAME: Record<Panel, string> = { files: 'Files', editor: 'Editor', preview: 'Preview' };
const STATUS_ITEMS = ['cursor', 'words', 'typst', 'compile', 'save', 'offline'];
const SPLIT_STEP = 0.02;
// The Explorer's arrow (M6-U10): it points left to hide the Explorer; CSS turns it round when hidden.
const ARROW =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const CHEVRON =
  '<svg class="dock-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function separator(id: string, label: string, controls: string): string {
  return `<div class="splitter" id="${id}" data-testid="${id}" role="separator" aria-orientation="vertical" ` +
    `aria-label="${label}" aria-controls="${controls}" tabindex="0"></div>`;
}

// Spec §10's wireframe: Explorer | Editor (tabs, editor, diagnostics, status bar) | Preview with the dock.
function shellHtml(): string {
  const tabs = PANELS.map(p =>
    `<button type="button" role="tab" id="phone-tab-${p}" data-testid="phone-tab-${p}" ` +
    `aria-controls="${CARD_ID[p]}" aria-selected="false" tabindex="-1">${PANEL_NAME[p]}</button>`).join('');
  const status = STATUS_ITEMS.map(s => `<span class="status-item" id="status-${s}" data-testid="status-${s}"></span>`).join('');
  return (
    `<div class="phone-tabs" role="tablist" aria-label="Panels">${tabs}</div>` +
    '<div class="workspace" id="workspace">' +
    '<section class="card-panel" id="card-explorer" data-testid="card-explorer" aria-label="Explorer">' +
    '<div class="explorer-host" id="explorer-host"></div>' +
    '</section>' +
    separator('splitter-left', 'Resize the explorer', 'card-explorer') +
    '<section class="card-panel" id="card-editor" data-testid="card-editor" aria-label="Editor">' +
    '<div class="panel-bar">' +
    `<button type="button" class="icon-btn explorer-toggle" id="btn-explorer-toggle" data-testid="btn-explorer-toggle" aria-controls="card-explorer">${ARROW}</button>` +
    '<div class="editor-tabs" id="editor-tabs" data-testid="editor-tabs"></div></div>' +
    '<div class="editor-host" id="editor-host"></div>' +
    '<div class="diagnostics-area">' +
    '<div id="diagnostics-summary" data-testid="diagnostics-summary"></div>' +
    '<ul id="diagnostics" data-testid="diagnostics-list"></ul>' +
    '</div>' +
    `<div class="status-bar" id="status-bar" data-testid="status-bar">${status}</div>` +
    '</section>' +
    separator('splitter-right', 'Resize the editor and preview', 'card-editor') +
    '<section class="card-panel" id="card-preview" data-testid="card-preview" aria-label="Preview">' +
    '<div class="preview-host" id="preview-host"></div>' +
    '<div class="dock" id="dock" data-testid="dock">' +
    '<div class="dock-header">' +
    `<button type="button" id="dock-toggle" data-testid="dock-toggle" aria-expanded="true" aria-controls="dock-body" title="Sync &amp; export">${CHEVRON}<span>Sync &amp; export</span></button>` +
    '<div id="dock-message" data-testid="dock-message" aria-live="polite"></div>' +
    '<div class="dock-actions" id="dock-actions"></div>' +
    '</div>' +
    '<div class="dock-body" id="dock-body"></div>' +
    '</div>' +
    '</section>' +
    '</div>'
  );
}

export function mountLayout(root: HTMLElement): LayoutApi {
  root.innerHTML = shellHtml();
  const doc = root.ownerDocument;
  const byId = (id: string): HTMLElement => {
    const el = doc.getElementById(id);
    if (!el) throw new Error(`layout: #${id} is missing`);
    return el;
  };
  const workspace = byId('workspace');
  const explorerToggle = byId('btn-explorer-toggle');

  let state: LayoutState = parseLayout(getSetting(SETTINGS_KEYS.layout));
  const render = () => {
    workspace.style.setProperty('--explorer-width', `${state.explorerWidth}px`);
    workspace.style.setProperty('--editor-fr', `${state.split}fr`);
    workspace.style.setProperty('--preview-fr', `${1 - state.split}fr`);
    workspace.dataset.explorer = state.explorerOpen ? 'open' : 'closed';
    const action = state.explorerOpen ? 'Hide' : 'Show';
    explorerToggle.setAttribute('aria-expanded', String(state.explorerOpen));
    explorerToggle.setAttribute('aria-label', `${action} Explorer`);
    explorerToggle.title = `${action} Explorer (Ctrl/Cmd+\\)`;
  };
  const update = (patch: Partial<LayoutState>) => {
    state = { ...state, ...patch };
    render();
    setSetting(SETTINGS_KEYS.layout, serializeLayout(state));
  };
  render();

  setupSplitter({
    handle: byId('splitter-left'),
    get: () => state.explorerWidth,
    set: v => update({ explorerWidth: Math.round(v) }),
    step: LAYOUT.splitterStepPx, min: LAYOUT.explorerMin, max: LAYOUT.explorerMax,
    fromPointer: e => e.clientX - workspace.getBoundingClientRect().left,
    onReset: () => update({ explorerWidth: DEFAULT_LAYOUT.explorerWidth }),
  });
  const rightHandle = byId('splitter-right');
  const editorCard = byId('card-editor');
  const previewCard = byId('card-preview');
  setupSplitter({
    handle: rightHandle,
    get: () => state.split,
    // Rounded so repeated 0.02 steps don't pile up floating-point noise in storage.
    set: v => update({ split: Math.round(v * 1000) / 1000 }),
    step: SPLIT_STEP, min: LAYOUT.splitMin, max: LAYOUT.splitMax,
    fromPointer: e => {
      const left = editorCard.getBoundingClientRect().left;
      const width = previewCard.getBoundingClientRect().right - left - rightHandle.offsetWidth;
      return width > 0 ? (e.clientX - left) / width : state.split;
    },
    onReset: () => update({ split: DEFAULT_LAYOUT.split }),
  });

  const dockToggle = byId('dock-toggle');
  const dockBody = byId('dock-body');
  const applyDock = (open: boolean) => {
    dockBody.hidden = !open;
    dockToggle.setAttribute('aria-expanded', String(open));
  };
  applyDock(getSetting(SETTINGS_KEYS.dock) !== 'hidden');
  dockToggle.addEventListener('click', () => {
    // `hidden` may also be the string 'until-found', which still counts as hidden.
    const open = dockBody.hidden !== false;
    applyDock(open);
    setSetting(SETTINGS_KEYS.dock, open ? 'open' : 'hidden');
  });

  const tabs = PANELS.map(p => byId(`phone-tab-${p}`));
  let current: Panel = 'editor';
  // The workspace's data-panel picks the one card shown on phones (shell.css); desktop ignores it.
  const showPanel = (p: Panel) => {
    current = p;
    workspace.dataset.panel = p;
    PANELS.forEach((q, i) => {
      tabs[i].setAttribute('aria-selected', String(q === p));
      tabs[i].tabIndex = q === p ? 0 : -1;
    });
  };
  tabs.forEach((tab, i) => tab.addEventListener('click', () => showPanel(PANELS[i])));
  tabs[0].parentElement?.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const shift = e.key === 'ArrowRight' ? 1 : PANELS.length - 1;
    const next = PANELS[(PANELS.indexOf(current) + shift) % PANELS.length];
    showPanel(next);
    tabs[PANELS.indexOf(next)].focus();
  });
  showPanel('editor');

  const toggleExplorer = () => update({ explorerOpen: !state.explorerOpen });
  explorerToggle.addEventListener('click', toggleExplorer);
  doc.addEventListener('keydown', e => {
    const isBackslash = e.key === '\\' || e.code === 'Backslash';
    if (isBackslash && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      toggleExplorer();
    }
  });

  return {
    explorer: byId('explorer-host'), editor: byId('editor-host'), preview: byId('preview-host'), status: byId('status-bar'),
    dock: byId('dock'), dockMessage: byId('dock-message'), dockActions: byId('dock-actions'),
    showPanel, toggleExplorer,
  };
}
