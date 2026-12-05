import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import './shell.css';
import { mountChrome } from './chrome';
import { mountLayout } from './layout';
import { setMessageElement } from './message';
import { safeStore } from './settings';

document.documentElement.dataset.app = 'mudrak';
mountChrome(document, safeStore());
const root = document.getElementById('app');
if (root) {
  const layout = mountLayout(root);
  setMessageElement(layout.dockMessage);
}
