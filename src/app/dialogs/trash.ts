import type { FileEntry, Project } from '../../core/types';

// The Trash dialog (spec §9.3): this project's deleted files and every deleted project, newest first,
// each with Restore and Delete forever. Trash keeps them for 30 days. Names go in as textContent.

export interface TrashDeps {
  files(): Promise<FileEntry[]>;
  projects(): Promise<Project[]>;
  restoreFile(file: FileEntry): Promise<void>;
  purgeFile(file: FileEntry): Promise<void>;
  restoreProject(project: Project): Promise<void>;
  purgeProject(project: Project): Promise<void>;
  notify(text: string): void;
}

const when = (at: number | undefined) => (at === undefined ? '' : new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' }));

export function mountTrashDialog(deps: TrashDeps): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-trash';
  dialog.setAttribute('aria-labelledby', 'trash-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="trash-title">Trash</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body trash-body"></div>';
  document.body.append(dialog);
  const body = dialog.querySelector<HTMLElement>('.trash-body');
  const failed = (err: unknown) => deps.notify(err instanceof Error ? err.message : String(err));

  function section(heading: string, rows: HTMLElement[]): HTMLElement[] {
    if (rows.length === 0) return [];
    const h = document.createElement('h3');
    h.textContent = heading;
    const list = document.createElement('ul');
    list.className = 'trash-list';
    list.append(...rows);
    return [h, list];
  }
  function row(name: string, deletedAt: number | undefined, restore: () => Promise<void>, purge: () => Promise<void>): HTMLElement {
    const li = document.createElement('li');
    li.className = 'trash-item';
    const label = document.createElement('span');
    label.className = 'trash-name';
    label.textContent = name;
    const date = document.createElement('span');
    date.className = 'trash-date';
    date.textContent = when(deletedAt);
    const button = (text: string, run: () => Promise<void>) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-secondary';
      b.textContent = text;
      // Every row has the same two buttons, so each names its item (review M2-R).
      b.setAttribute('aria-label', `${text} ${name}`);
      b.addEventListener('click', () => void run().then(render).catch(failed));
      return b;
    };
    li.append(label, date, button('Restore', restore), button('Delete forever', purge));
    return li;
  }

  async function render(): Promise<void> {
    const [files, projects] = await Promise.all([deps.files(), deps.projects()]);
    const parts = [
      ...section('Files in this project', files.map(f => row(f.path, f.trashedAt, () => deps.restoreFile(f), () => deps.purgeFile(f)))),
      ...section('Projects', projects.map(p => row(p.name, p.trashedAt, () => deps.restoreProject(p), () => deps.purgeProject(p)))),
    ];
    const empty = document.createElement('p');
    empty.textContent = 'Trash is empty.';
    body?.replaceChildren(...(parts.length ? parts : [empty]));
  }

  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  return {
    open() {
      void render().catch(failed);
      if (!dialog.open) dialog.showModal();
    },
  };
}
