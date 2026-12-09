import type { NameConflictChoice } from '../../import/run';

// Asked when an imported file's name is taken in the project (spec §7.2): Replace, Keep both or
// Skip, with "Apply to all". Closing the dialog (Escape) skips the file.

export function askNameConflict(path: string): Promise<{ choice: NameConflictChoice; applyToAll: boolean }> {
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-name-conflict';
  dialog.setAttribute('aria-labelledby', 'name-conflict-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="name-conflict-title">This name is taken</h2></div>' +
    '<div class="dialog-body"><p class="name-conflict-path"></p>' +
    '<label class="name-conflict-all"><input type="checkbox"> Apply to all</label></div>' +
    '<div class="dialog-footer">' +
    '<button type="button" class="btn-secondary" data-choice="skip">Skip</button>' +
    '<button type="button" class="btn-secondary" data-choice="keep-both">Keep both</button>' +
    '<button type="button" class="btn-secondary" data-choice="replace">Replace</button></div>';
  const line = dialog.querySelector('.name-conflict-path');
  if (line) line.textContent = `${path} already exists in this project.`;
  document.body.append(dialog);
  return new Promise(resolve => {
    const finish = (choice: NameConflictChoice) => {
      const applyToAll = dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked ?? false;
      dialog.close();
      dialog.remove();
      resolve({ choice, applyToAll });
    };
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-choice]')) {
      button.addEventListener('click', () => finish(button.dataset.choice as NameConflictChoice));
    }
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      finish('skip');
    });
    dialog.showModal();
    // The safe answer has the focus, so Enter never replaces a file by accident (review M2-R).
    dialog.querySelector<HTMLButtonElement>('[data-choice="keep-both"]')?.focus();
  });
}
