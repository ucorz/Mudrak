import { SETTINGS_KEYS } from '../../core/constants';
import { getSetting, setSetting } from '../settings';
import { registerSettingsSection } from './settings';

// The sections every build has: Packages and Storage (M3-T06), and Fonts (M3-T07). Loaded with the
// dialog, on first use.
export function registerDefaultSections(openStorage: (() => void) | undefined, closeSettings: () => void, openFonts?: () => void): void {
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
}
