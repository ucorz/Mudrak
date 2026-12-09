// The Settings dialog (spec §8.3, §10): a native <dialog> with one titled section per registered
// part, in registration order. Later milestones register their own (Drive in M5, fonts in M3-T07).

export interface SettingsSection { id: string; title: string; render(container: HTMLElement): void }

const sections: SettingsSection[] = [];
let dialog: HTMLDialogElement | null = null;

export function registerSettingsSection(s: SettingsSection): void {
  const at = sections.findIndex(x => x.id === s.id);
  if (at >= 0) sections[at] = s;
  else sections.push(s);
}

function build(): HTMLDialogElement {
  const el = document.createElement('dialog');
  el.dataset.testid = 'dialog-settings';
  el.setAttribute('aria-labelledby', 'settings-title');
  el.innerHTML =
    '<div class="dialog-header"><h2 id="settings-title">Settings</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body settings-body"></div>';
  el.querySelector('[data-close]')?.addEventListener('click', () => el.close());
  document.body.append(el);
  return el;
}

export function openSettings(): void {
  dialog ??= build();
  const body = dialog.querySelector<HTMLElement>('.settings-body');
  // Each opening draws the sections again, so they show the stored values.
  body?.replaceChildren(...sections.map(s => {
    const part = document.createElement('section');
    part.dataset.section = s.id;
    const title = document.createElement('h3');
    title.id = `settings-${s.id}`;
    title.textContent = s.title;
    const content = document.createElement('div');
    part.append(title, content);
    s.render(content);
    return part;
  }));
  if (!dialog.open) dialog.showModal();
}
