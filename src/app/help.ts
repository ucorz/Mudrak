import './help.css';
import { SHORTCUT_HELP } from './shortcuts-help';

// Help and shortcuts (spec §9.6, §10), ported from gati-chitra's help.ts: a native <dialog> with the
// shortcut table and a short syntax cheat sheet, Typst's here where gati-chitra has Mermaid's. Built on
// first opening (lazy); every text goes in as textContent.

const TYPST_BASICS: readonly (readonly [element: string, syntax: string])[] = [
  ['Headings', '= Title, == Section'],
  ['Bold and italic', '*bold*, _italic_'],
  ['Lists', '- item, + numbered item, / Term: description'],
  ['Maths', '$x^2$ in a line, $ x^2 $ on its own line'],
  ['Link', '#link("https://typst.app")[Typst]'],
  ['Image', '#image("images/fig.png", width: 80%)'],
  ['Label and reference', '= Intro <intro>, then @intro'],
  ['Set and show rules', '#set text(size: 11pt), #show heading: set text(blue)'],
  ['Comments', '// to the end of the line, /* a block */'],
];
const LEARN: readonly (readonly [text: string, href: string])[] = [
  ['Typst tutorial', 'https://typst.app/docs/tutorial/'],
  ['Typst reference', 'https://typst.app/docs/reference/'],
  ['Typst Universe', 'https://typst.app/universe/'],
];

function table(caption: string, head: readonly [string, string], rows: readonly (readonly [string, string])[], cell: 'kbd' | 'code', first: boolean): HTMLElement {
  const section = document.createElement('section');
  const title = document.createElement('h3');
  title.textContent = caption;
  const el = document.createElement('table');
  el.className = 'help-table';
  const header = el.createTHead().insertRow();
  for (const text of head) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    header.append(th);
  }
  const body = el.createTBody();
  for (const [a, b] of rows) {
    const row = body.insertRow();
    const code = document.createElement(cell);
    code.textContent = first ? a : b;
    const [left, right] = [row.insertCell(), row.insertCell()];
    if (first) {
      left.append(code);
      right.textContent = b;
    } else {
      left.textContent = a;
      right.append(code);
    }
  }
  section.append(title, el);
  return section;
}

let dialog: HTMLDialogElement | null = null;

function build(): HTMLDialogElement {
  const el = document.createElement('dialog');
  el.className = 'help-dialog';
  el.dataset.testid = 'dialog-help';
  el.setAttribute('aria-labelledby', 'help-title');
  el.innerHTML =
    '<div class="dialog-header"><h2 id="help-title">Help and shortcuts</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<div class="dialog-body"></div>';
  const body = el.querySelector('.dialog-body') as HTMLElement;
  const note = document.createElement('p');
  note.className = 'help-note';
  note.textContent = 'Mod is Ctrl on Windows and Linux, and Cmd on macOS.';
  // The site's own pages: what Mudrak is, where data goes, the terms and the bundled licences (review M6-R, M6-H2).
  const pages = document.createElement('p');
  pages.className = 'help-note';
  for (const [text, file] of [['About Mudrak', 'about.html'], ['Privacy', 'privacy.html'], ['Terms', 'terms.html'], ['Licences', 'LICENSES/third-party.txt']]) {
    const link = Object.assign(document.createElement('a'), { textContent: text, href: `${import.meta.env.BASE_URL}${file}`, target: '_blank', rel: 'noopener' });
    pages.append(...(pages.childNodes.length > 0 ? [' · ', link] : [link]));
  }
  // Where to go past the cheat sheet (M6-U6): typst.app's own documents, each in a new tab.
  const learn = document.createElement('p');
  learn.className = 'help-note';
  learn.append('Learn more: ');
  for (const [text, href] of LEARN) {
    const link = Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener noreferrer' });
    learn.append(...(learn.childNodes.length > 1 ? [' · ', link] : [link]));
  }
  body.append(
    table('Keyboard shortcuts', ['Keys', 'Action'], SHORTCUT_HELP.map(s => [s.keys, s.action] as const), 'kbd', true),
    note,
    table('Typst basics', ['Element', 'Syntax'], TYPST_BASICS, 'code', false),
    learn,
    pages,
  );
  el.querySelector('[data-close]')?.addEventListener('click', () => el.close());
  document.body.append(el);
  return el;
}

export function helpDialog(): { open(): void } {
  const el = (dialog ??= build());
  return { open: () => { if (!el.open) el.showModal(); } };
}
