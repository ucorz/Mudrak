// Opens the Settings dialog (M3-T06). The dialog and its sections load on first use, so they stay out
// of the first download.
let ready: Promise<typeof import('./dialogs/settings')> | null = null;

export function openSettingsDialog(openStorage: (() => void) | undefined, notify: (text: string) => void, openFonts?: () => void): void {
  ready ??= Promise.all([import('./dialogs/settings'), import('./dialogs/settings-sections')]).then(([dialog, sections]) => {
    sections.registerDefaultSections(openStorage, () => document.querySelector<HTMLDialogElement>('[data-testid="dialog-settings"]')?.close(), openFonts, notify);
    return dialog;
  });
  ready.then(dialog => dialog.openSettings(), () => {
    ready = null;
    notify('Settings could not be opened. Try again.');
  });
}
