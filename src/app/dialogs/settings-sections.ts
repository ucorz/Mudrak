import { SETTINGS_KEYS } from '../../core/constants';
import { editorPrefs, FONT_SIZES, setEditorPrefs } from '../editor/editor-prefs';
import { getSetting, setSetting } from '../settings';
import { renderBackupSection, renderDriveSection } from './settings-drive';
import { registerSettingsSection } from './settings';

// Spellcheck and font size (M4-T05). The open editor follows each change at once (editor-prefs.ts).
function renderEditorSection(container: HTMLElement): void {
  const prefs = editorPrefs();
  const label = document.createElement('label');
  label.className = 'settings-switch';
  const spellcheck = document.createElement('input');
  spellcheck.type = 'checkbox';
  spellcheck.setAttribute('role', 'switch');
  spellcheck.dataset.testid = 'setting-spellcheck';
  spellcheck.checked = prefs.spellcheck;
  spellcheck.addEventListener('change', () => setEditorPrefs({ spellcheck: spellcheck.checked }));
  const text = document.createElement('span');
  text.textContent = 'Spellcheck';
  label.append(spellcheck, text);
  const hint = document.createElement('p');
  hint.className = 'settings-hint';
  hint.textContent = "Uses your browser's spellchecker, which doesn't know Typst markup.";
  const field = document.createElement('label');
  field.className = 'settings-field';
  const name = document.createElement('span');
  name.textContent = 'Font size';
  const size = document.createElement('select');
  size.dataset.testid = 'setting-font-size';
  for (let px = FONT_SIZES.min; px <= FONT_SIZES.max; px += 1) size.add(new Option(`${px} px`, String(px)));
  size.value = String(prefs.fontSize);
  size.addEventListener('change', () => setEditorPrefs({ fontSize: Number(size.value) }));
  field.append(name, size);
  container.append(label, hint, field);
}

// The sections every build has: Editor (M4-T05), Packages and Storage (M3-T06), Fonts (M3-T07) and
// Google Drive (M5-T04). Loaded with the dialog, on first use.
export function registerDefaultSections(openStorage: (() => void) | undefined, closeSettings: () => void, openFonts?: () => void, notify: (text: string) => void = () => undefined): void {
  registerSettingsSection({ id: 'editor', title: 'Editor', render: renderEditorSection });
  registerSettingsSection({
    id: 'packages',
    title: 'Packages',
    render(container) {
      const label = document.createElement('label');
      label.className = 'settings-switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('role', 'switch');
      input.dataset.testid = 'setting-auto-packages';
      input.checked = getSetting(SETTINGS_KEYS.autoPackages) !== 'false';
      input.addEventListener('change', () => setSetting(SETTINGS_KEYS.autoPackages, String(input.checked)));
      const text = document.createElement('span');
      text.textContent = 'Download packages automatically';
      const hint = document.createElement('p');
      hint.className = 'settings-hint';
      hint.textContent = 'Packages come from packages.typst.org when a project imports them. Off: nothing is downloaded until you choose "Make available offline".';
      label.append(input, text);
      container.append(label, hint);
    },
  });
  registerSettingsSection({
    id: 'fonts',
    title: 'Fonts',
    render(container) {
      const hint = document.createElement('p');
      hint.className = 'settings-hint';
      hint.textContent = 'Font files in the project (.ttf, .otf, .ttc) are used automatically. Packs for Chinese and colour emoji are downloaded only when you ask.';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.textContent = 'Open fonts…';
      button.disabled = !openFonts;
      button.addEventListener('click', () => {
        closeSettings();
        openFonts?.();
      });
      container.append(hint, button);
    },
  });
  registerSettingsSection({
    id: 'storage',
    title: 'Storage',
    render(container) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.textContent = 'Storage…';
      button.disabled = !openStorage;
      button.addEventListener('click', () => {
        closeSettings();
        openStorage?.();
      });
      container.append(button);
    },
  });
  registerSettingsSection({
    id: 'drive',
    title: 'Google Drive',
    render: container => renderDriveSection(container, { buildClientId: String(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''), origin: location.origin, notify }),
  });
  registerSettingsSection({ id: 'backups', title: 'Backups', render: renderBackupSection });
}
