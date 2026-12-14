import type { Project, ProjectId } from '../../core/types';
import type { ProjectStore } from '../../storage/project-store';
import { failureText } from '../import-ui';
import { fetchTemplate, type TemplateEntry } from '../project-loader';

// The Templates dialog (spec §9.5): one card per built-in template with its name and description.
// "Create" makes a new project from it and switches to it. The templates are part of the site, so
// the service worker has them after the first visit. Names and descriptions go in as textContent.
// It is also where New project starts (M6-U7), titled so, with a blank project as the first card.

// Not in templates/index.json: it needs nothing from the site, so it shows at once and still works if
// the templates fail to load.
const BLANK: TemplateEntry = { id: 'blank', name: 'Blank project', description: 'An empty main.typ, to start from scratch.', main: 'main.typ', files: [] };

export function mountTemplatesDialog(opts: {
  base: string; store: ProjectStore; switchTo(id: ProjectId): void; notify(text: string): void;
  createBlank(): Promise<Project>;   // the "Untitled" project New project used to make at once
}): { open(): void } {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-templates';
  dialog.setAttribute('aria-labelledby', 'templates-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="templates-title">New project</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<ul class="dialog-body template-list"></ul>';
  document.body.append(dialog);
  const list = dialog.querySelector('ul');
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  // A full disk says so (MSG.storageFull); anything else gives its own reason.
  const failed = (err: unknown) => opts.notify(failureText(err));

  async function create(entry: TemplateEntry, buttons: HTMLButtonElement[]): Promise<void> {
    for (const b of buttons) b.disabled = true;
    try {
      const project = entry.id === BLANK.id ? await opts.createBlank() : await fromTemplate(entry);
      dialog.close();
      opts.switchTo(project.id);
    } finally {
      for (const b of buttons) b.disabled = false;
    }
  }

  async function fromTemplate(entry: TemplateEntry): Promise<Project> {
    const template = await fetchTemplate(opts.base, entry.id);
    return opts.store.createProject({ name: template.name, origin: 'template', mainFile: template.main, files: template.files });
  }

  function render(entries: TemplateEntry[]): void {
    const buttons: HTMLButtonElement[] = [];
    list?.replaceChildren(...[BLANK, ...entries].map(entry => {
      const card = document.createElement('li');
      card.className = 'template-card';
      const name = document.createElement('h3');
      name.textContent = entry.name;
      const description = document.createElement('p');
      description.textContent = entry.description;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.textContent = 'Create';
      button.setAttribute('aria-label', `Create ${entry.name}`);
      button.addEventListener('click', () => void create(entry, buttons).catch(failed));
      buttons.push(button);
      card.append(name, description, button);
      return card;
    }));
  }

  render([]);
  let loaded: Promise<void> | null = null;
  return {
    open() {
      loaded ??= fetch(new URL('templates/index.json', opts.base))
        .then(res => {
          if (!res.ok) throw new Error(`Templates not found (HTTP ${res.status}).`);
          return res.json() as Promise<TemplateEntry[]>;
        })
        .then(render, (err: unknown) => {
          loaded = null;
          failed(err);
        });
      if (!dialog.open) dialog.showModal();
    },
  };
}
