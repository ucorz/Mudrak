import type { Project, ProjectId } from '../../core/types';
import type { ProjectStore } from '../../storage/project-store';
import { failureText } from '../import-ui';
import { fetchTemplate, type TemplateEntry } from '../project-loader';

// The Templates dialog (spec §9.5): one card per built-in template with its name and description.
// "Create" makes a new project from it and switches to it. The templates are part of the site, so
// the service worker has them after the first visit. Names and descriptions go in as textContent.
// It is also where New project starts (M6-U7), titled so, with a blank project as the first card.

// Not in templates/index.json: it needs nothing from the site, so it shows at once and still works if
// the templates fail to load. It makes what New project used to make at once: a main.typ holding a title.
const BLANK: TemplateEntry = { id: 'blank', name: 'Blank project', description: 'A main.typ with just a title, to start from scratch.', main: 'main.typ', files: [] };

export function mountTemplatesDialog(opts: {
  base: string; store: ProjectStore; switchTo(id: ProjectId): void; notify(text: string): void;
  createBlank(): Promise<Project>;
}): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-templates';
  dialog.setAttribute('aria-labelledby', 'templates-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="templates-title">New project</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<p class="templates-status" role="alert"></p>' +
    '<ul class="dialog-body template-list"></ul>';
  document.body.append(dialog);
  const list = dialog.querySelector('ul') as HTMLUListElement;
  const status = dialog.querySelector('.templates-status') as HTMLElement;
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  // A full disk says so (MSG.storageFull); anything else gives its own reason. While the dialog is
  // open the reason shows in it: the dock is under the dialog's backdrop (review of M6-U7). The line
  // stays rendered, empty, as live regions here do: one that appears with its text may go unannounced.
  const failed = (err: unknown) => {
    if (!dialog.open) return opts.notify(failureText(err));
    status.textContent = failureText(err);
  };

  // One flag for every card, those added later included, so a second click can't start a second project.
  let creating = false;
  const buttons = () => [...list.querySelectorAll<HTMLButtonElement>('.template-card button')];
  async function create(entry: TemplateEntry): Promise<void> {
    if (creating) return;
    creating = true;
    status.textContent = '';
    for (const b of buttons()) b.disabled = true;
    try {
      const project = entry === BLANK ? await opts.createBlank() : await fromTemplate(entry);
      dialog.close();
      opts.switchTo(project.id);
    } finally {
      creating = false;
      for (const b of buttons()) b.disabled = false;
    }
  }

  async function fromTemplate(entry: TemplateEntry): Promise<Project> {
    const template = await fetchTemplate(opts.base, entry.id);
    return opts.store.createProject({ name: template.name, origin: 'template', mainFile: template.main, files: template.files });
  }

  function card(entry: TemplateEntry): HTMLLIElement {
    const item = document.createElement('li');
    item.className = 'template-card';
    const name = document.createElement('h3');
    name.textContent = entry.name;
    const description = document.createElement('p');
    description.textContent = entry.description;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = 'Create';
    button.setAttribute('aria-label', `Create ${entry.name}`);
    button.disabled = creating;
    button.addEventListener('click', () => void create(entry).catch(failed));
    item.append(name, description, button);
    return item;
  }

  // The blank card is drawn once and the templates are added after it, never rebuilt: focus on it
  // survives the list arriving (review of M6-U7).
  list.append(card(BLANK));
  let loaded: Promise<void> | null = null;
  return {
    open() {
      status.textContent = '';
      loaded ??= fetch(new URL('templates/index.json', opts.base))
        .then(res => {
          if (!res.ok) throw new Error(`Templates not found (HTTP ${res.status}).`);
          return res.json() as Promise<TemplateEntry[]>;
        })
        .then(entries => { list.append(...entries.map(card)); }, (err: unknown) => {
          loaded = null;
          failed(err);
        });
      if (!dialog.open) dialog.showModal();
    },
  };
}
