import { SETTINGS_KEYS } from '../../core/constants';
import { MSG } from '../../core/messages';
import { CLIENT_ID_RE, effectiveClientId } from '../../sync/tokens';
import { getSetting, removeSetting, setSetting } from '../settings';

// Settings → Google Drive (spec §11.1, M5-T04): a Client ID that overrides the build's, the page's
// origin to register for it in Google Cloud, and a confirmation before changing an ID in use, since
// Drive shows each Client ID only the files it made. Hidden on a build with its own ID (M6-H4).

export interface DriveSectionDeps { buildClientId: string; origin: string; notify(text: string): void }

const KEY = SETTINGS_KEYS.googleClientId;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: { className?: string; testid?: string; text?: string } = {}): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.testid) node.dataset.testid = props.testid;
  if (props.text !== undefined) node.textContent = props.text;
  return node;
}

export function renderDriveSection(container: HTMLElement, deps: DriveSectionDeps): void {
  const field = el('label', { className: 'settings-field' });
  const input = el('input', { testid: 'setting-client-id' });
  input.type = 'text';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.placeholder = '123456789-abc.apps.googleusercontent.com';
  input.value = getSetting(KEY) ?? deps.buildClientId;
  field.append(el('span', { text: 'OAuth Client ID' }), input);
  const save = el('button', { className: 'btn-secondary', testid: 'btn-client-id-save', text: 'Save' });
  save.type = 'button';
  const error = el('p', { className: 'settings-error', testid: 'client-id-error', text: MSG.clientIdInvalid });
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const confirm = el('div', { className: 'settings-confirm', testid: 'client-id-confirm' });
  confirm.hidden = true;
  const change = el('button', { className: 'btn-primary', testid: 'btn-client-id-change', text: 'Change Client ID' });
  const cancel = el('button', { className: 'btn-secondary', testid: 'btn-client-id-cancel', text: 'Cancel' });
  change.type = cancel.type = 'button';
  confirm.append(el('p', { className: 'settings-hint', text: MSG.clientIdChange }), change, cancel);

  const origin = el('p', { className: 'settings-hint' });
  origin.append('This site: ', el('code', { testid: 'client-id-origin', text: deps.origin }), ' ');
  const copy = el('button', { className: 'btn-secondary', testid: 'btn-copy-origin', text: 'Copy' });
  copy.type = 'button';
  copy.setAttribute('aria-label', 'Copy this site’s address');
  origin.append(copy);
  // Syncing 5 seconds after the last save (spec §11.4, M5-T06): on unless switched off here.
  const auto = el('label', { className: 'settings-switch' });
  const autoInput = el('input', { testid: 'setting-auto-sync' });
  autoInput.type = 'checkbox';
  autoInput.setAttribute('role', 'switch');
  autoInput.checked = getSetting(SETTINGS_KEYS.autoSync) !== 'false';
  autoInput.addEventListener('change', () => setSetting(SETTINGS_KEYS.autoSync, String(autoInput.checked)));
  auto.append(autoInput, el('span', { text: 'Sync automatically' }));
  // A site built with its own Client ID keeps it out of sight (M6-H4): it is the host's, and another
  // one would hide the user's Drive files. A pasted ID still shows, so that it can be cleared.
  const hasBuiltIn = CLIENT_ID_RE.test(deps.buildClientId.trim());
  if (!hasBuiltIn || getSetting(KEY) !== null) {
    container.append(field, save, error, confirm, origin, el('p', { className: 'settings-hint', text: MSG.addOrigin(deps.origin) }));
  }
  container.append(auto);

  // An empty field goes back to the build's ID. Any change that swaps one working ID for another
  // waits for "Change Client ID".
  let pending: string | null = null;
  const apply = (value: string) => {
    if (value === '') removeSetting(KEY);
    else setSetting(KEY, value);
    confirm.hidden = true;
  };
  save.addEventListener('click', () => {
    const value = input.value.trim();
    confirm.hidden = true;
    error.hidden = value === '' || CLIENT_ID_RE.test(value);
    if (!error.hidden) return input.focus();
    const current = effectiveClientId(deps.buildClientId, getSetting(KEY));
    const next = effectiveClientId(deps.buildClientId, value || null);
    if (current === null || next === current) return apply(value);
    pending = value;
    confirm.hidden = false;
    change.focus();
  });
  change.addEventListener('click', () => { if (pending !== null) apply(pending); pending = null; });
  cancel.addEventListener('click', () => {
    pending = null;
    confirm.hidden = true;
    input.value = getSetting(KEY) ?? deps.buildClientId;
    input.focus();
  });
  // Written in the click's own task: Safari refuses clipboard writes made later.
  copy.addEventListener('click', () => {
    navigator.clipboard.writeText(deps.origin).then(() => { copy.textContent = 'Copied'; }, () => deps.notify(MSG.copyFailed));
  });
}

// Settings → Backups (M5-T08): older backups go to the Drive bin only once the user has said so here.
export function renderBackupSection(container: HTMLElement): void {
  const label = el('label', { className: 'settings-switch' });
  const input = el('input', { testid: 'setting-backup-retention' });
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.checked = getSetting(SETTINGS_KEYS.backupRetentionConfirmed) === 'true';
  input.addEventListener('change', () => setSetting(SETTINGS_KEYS.backupRetentionConfirmed, String(input.checked)));
  label.append(input, el('span', { text: MSG.backupRetention }));
  container.append(label);
}
