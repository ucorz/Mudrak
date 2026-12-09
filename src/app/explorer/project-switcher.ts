import { SETTINGS_KEYS } from '../../core/constants';
import type { Project, ProjectId } from '../../core/types';
import type { ProjectStore } from '../../storage/project-store';
import { getSetting } from '../settings';

// The project switcher at the top of the Explorer (spec §10): a button with the current project's
// name that opens a menu of every project (newest first, the current one checked), then actions.
// It follows the ARIA menu-button pattern. Names are user data, so they go in as textContent.
// `name` is the open project's name, shown at once: reading the list takes a moment, and a button
// with no text has no accessible name (axe caught it in that moment).

export interface SwitcherAction { id: string; label: string; run(): void }

const CHEVRON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export function mountProjectSwitcher(el: HTMLElement, store: ProjectStore, opts: { currentId?: ProjectId | null; name?: string; onSwitch(id: ProjectId): void; actions: SwitcherAction[]; badge?(p: Project): Promise<string | null> }): { refresh(): Promise<void>; addAction(a: SwitcherAction): void } {
  const actions = [...opts.actions];
  let projects: Project[] = [];
  el.innerHTML =
    '<div class="project-switcher">' +
    '<button type="button" class="switcher-toggle" data-testid="project-switcher" aria-haspopup="menu" aria-expanded="false" aria-controls="project-menu">' +
    `<span class="switcher-name"></span>${CHEVRON}</button>` +
    '<div class="switcher-menu" id="project-menu" role="menu" aria-label="Projects" hidden></div>' +
    '</div>';
  const toggle = el.querySelector<HTMLButtonElement>('.switcher-toggle');
  const name = el.querySelector<HTMLElement>('.switcher-name');
  const menu = el.querySelector<HTMLElement>('.switcher-menu');
  if (!toggle || !name || !menu) throw new Error('The project switcher could not be built.');
  name.textContent = opts.name ?? '';

  // This page's project: the shared setting names whichever project a tab opened last (review M2-R).
  const current = () => opts.currentId ?? getSetting(SETTINGS_KEYS.currentProject) ?? projects[0]?.id ?? null;
  const items = () => [...menu.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]')];
  const item = (role: string, label: string, data: Record<string, string>) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'switcher-item';
    button.setAttribute('role', role);
    button.tabIndex = -1;
    button.textContent = label;
    Object.assign(button.dataset, data);
    return button;
  };
  const build = () => {
    const now = current();
    const rows: HTMLElement[] = projects.map(p => {
      const row = item('menuitemradio', '', { projectId: p.id });
      const label = document.createElement('span');
      label.textContent = p.name;
      row.append(label);
      row.setAttribute('aria-checked', String(p.id === now));
      // A small note beside the name (M3-T06: offline readiness), filled in when it has been worked out.
      const note = document.createElement('span');
      note.className = 'switcher-badge';
      note.dataset.testid = 'project-badge';
      note.hidden = true;
      row.append(note);
      void opts.badge?.(p).then(text => {
        note.textContent = text ?? '';
        note.hidden = !text;
      }, () => undefined);
      return row;
    });
    if (actions.length > 0) {
      const line = document.createElement('div');
      line.className = 'switcher-separator';
      line.setAttribute('role', 'separator');
      rows.push(line, ...actions.map(a => item('menuitem', a.label, { actionId: a.id })));
    }
    menu.replaceChildren(...rows);
    name.textContent = projects.find(p => p.id === now)?.name ?? '';
  };

  const isOpen = () => !menu.hidden;
  const refresh = async () => {
    projects = await store.listProjects();
    build();
  };
  // The list is read again on every opening: another tab or an import may have added a project.
  const open = async (last = false) => {
    await refresh();
    menu.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    const list = items();
    (last ? list[list.length - 1] : list.find(b => b.getAttribute('aria-checked') === 'true') ?? list[0])?.focus();
  };
  const close = (focusToggle: boolean) => {
    if (!isOpen()) return;
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (focusToggle) toggle.focus();
  };

  toggle.addEventListener('click', () => (isOpen() ? close(false) : void open()));
  toggle.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    void open(e.key === 'ArrowUp');
  });
  menu.addEventListener('keydown', e => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : e.key === 'ArrowDown' ? (at + 1) % list.length : e.key === 'ArrowUp' ? (at - 1 + list.length) % list.length : -1;
    if (to >= 0) {
      e.preventDefault();
      list[to]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') close(false);
  });
  menu.addEventListener('click', e => {
    const chosen = e.target instanceof Element ? e.target.closest<HTMLElement>('[role^="menuitem"]') : null;
    if (!chosen) return;
    close(false);
    const { projectId, actionId } = chosen.dataset;
    if (projectId && projectId !== current()) opts.onSwitch(projectId);
    actions.find(a => a.id === actionId)?.run();
  });
  document.addEventListener('pointerdown', e => {
    if (isOpen() && e.target instanceof Node && !el.contains(e.target)) close(false);
  });

  return {
    refresh,
    addAction(a) {
      actions.push(a);
      build();
    },
  };
}
