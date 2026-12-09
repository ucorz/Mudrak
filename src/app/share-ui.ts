import { LIMITS } from '../core/constants';
import { MSG } from '../core/messages';
import { registerCommand } from './commands';

// The dock's Share button (spec §9.4, M4-T08): it copies a link that holds a single-file project's
// text. The encoder loads on first use. Safari writes to the clipboard only in the task of the click,
// so the link goes to the clipboard as a promise; browsers that can't take one get the text after.

export interface ShareSource { files(): string[]; text(path: string): string | undefined }

const ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>' +
  '<path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

async function copyText(text: Promise<string>): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]);
  } catch {
    // No promise in ClipboardItem here, or no ClipboardItem; a link that failed throws its own error.
    await navigator.clipboard.writeText(await text);
  }
}

export function mountShareButton(dock: HTMLElement, source: ShareSource, notify: (text: string) => void): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn action-btn';
  button.dataset.testid = 'btn-share';
  button.setAttribute('aria-label', 'Copy share link');
  button.title = 'Copy share link';
  button.innerHTML = `${ICON}<span class="action-label">Share</span>`;
  dock.prepend(button);

  const share = () => {
    const files = source.files();
    const text = files.length === 1 ? source.text(files[0]) : undefined;
    if (text === undefined) {
      notify(MSG.shareMultiFile);
      return;
    }
    const link = import('../core/share').then(async m => {
      const payload = await m.encodeShare(text);
      if (payload.length > LIMITS.shareMaxChars) throw new m.ShareError('too-long');
      return m.shareUrl(location.href, payload);
    });
    copyText(link).then(() => notify(MSG.shareCopied), (err: unknown) => notify(err instanceof Error && err.name === 'ShareError' ? MSG.shareTooLong : MSG.copyFailed));
  };
  button.addEventListener('click', share);
  registerCommand({ id: 'share', title: 'Copy share link', run: share });
}
