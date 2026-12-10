import { MSG } from '../core/messages';

let messageElement: HTMLElement | null = null;
// The last error, for "Copy diagnostic info" (M4-T04): the dock's engine failure or stopped compile,
// or an error nothing caught (noteError).
let lastError: string | undefined;
const ERRORS: readonly string[] = [MSG.engineFailed, MSG.compileTimeout];

export const lastErrorText = (): string | undefined => lastError;
export function noteError(text: string): void {
  lastError = text;
}

export function setMessageElement(el: HTMLElement | null): void {
  messageElement = el;
}

export function showMessage(
  text: string,
  action?: { label: string; run: () => void },
): void {
  const el =
    messageElement ??
    (typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('#message')
      : null);
  if (ERRORS.includes(text)) lastError = text;
  if (!el) return;

  el.textContent = text;

  if (action && text) {
    el.appendChild(document.createTextNode(' '));
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      action.run();
    });
    el.appendChild(button);
  }
}
