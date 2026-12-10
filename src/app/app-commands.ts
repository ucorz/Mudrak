import { ENGINE } from '../core/constants';
import { MSG } from '../core/messages';
import { registerCommand, setWorkspace, type Workspace } from './commands';
import { diagnosticInfo } from './diagnostic-info';
import { lastErrorText, noteError, showMessage } from './message';

// The palette's commands that belong to the page as a whole (M4-T04), and the workspace that quick
// open and find in project read. Kept out of main.ts to keep that file short. Each feature module
// registers its own commands where it mounts.

const PALETTE_PREFETCH_MS = 2000;

export function registerAppCommands(target: Window, deps: { compile(): void; exportPdf(): void; toggleExplorer(): void; openHistory?: (() => void) | undefined; workspace: Workspace }): void {
  setWorkspace(deps.workspace);
  registerCommand({ id: 'compile', title: 'Compile now', shortcut: 'Mod+Enter', run: deps.compile });
  registerCommand({ id: 'export-pdf', title: 'Export PDF', shortcut: 'Mod+Shift+E', run: deps.exportPdf });
  registerCommand({ id: 'toggle-explorer', title: 'Toggle Explorer', shortcut: 'Mod+\\', run: deps.toggleExplorer });
  if (deps.openHistory) registerCommand({ id: 'history', title: 'History of this file…', run: deps.openHistory });
  registerCommand({ id: 'diagnostic-info', title: 'Copy diagnostic info', run: () => copyDiagnosticInfo(target.navigator) });
  const outlineTab = target.document.getElementById('explorer-mode-outline');
  if (outlineTab) registerCommand({ id: 'show-outline', title: 'Show outline', run: () => showOutline(target.document, outlineTab, deps.toggleExplorer) });
  // The palette loads on first use. Fetching it once the page has settled means the first shortcut
  // opens it at once, so the keys typed next go to the palette, not into the document.
  target.setTimeout(() => void import('./dialogs/palette').catch(() => undefined), PALETTE_PREFETCH_MS);
  // An error nothing caught counts as the last error too.
  target.addEventListener('error', e => noteError(e.message));
  target.addEventListener('unhandledrejection', e => noteError(e.reason instanceof Error ? e.reason.message : String(e.reason)));
}

// Show outline (M4-T03's view, from the palette since M4-T11). Choosing the tab alone would do nothing
// visible while the Explorer is closed (Mod+\) or, on a phone, behind another panel, so both come
// forward first. The phone tabs are clicked only where they show: on a desktop, choosing Files there
// would leave the phone layout on Files the next time the window narrows.
function showOutline(doc: Document, tab: HTMLElement, toggleExplorer: () => void): void {
  if (doc.getElementById('workspace')?.dataset.explorer === 'closed') toggleExplorer();
  const phoneTab = doc.getElementById('phone-tab-files');
  if (phoneTab && phoneTab.getClientRects().length > 0) phoneTab.click();
  tab.click();
  tab.focus();
}

// The clipboard is written in the same task as the key or click that ran the command: Safari refuses
// a write that comes after an await.
function copyDiagnosticInfo(nav: Navigator): Promise<void> {
  const text = diagnosticInfo({ appVersion: __APP_VERSION__, typstVersion: ENGINE.typstVersion, tsVersion: ENGINE.tsVersion, userAgent: nav.userAgent, lastError: lastErrorText() });
  return nav.clipboard.writeText(text).then(() => showMessage(MSG.diagnosticCopied), () => showMessage(MSG.copyFailed));
}
