import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './tokens.css';
import './chrome.css';
import './style.css';
import { mountChrome } from './chrome';
import { safeStore } from './settings';

document.documentElement.dataset.app = 'mudrak';
mountChrome(document, safeStore());
