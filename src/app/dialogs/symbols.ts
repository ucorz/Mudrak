import './symbols.css';

// The symbol picker (spec §9.2, M4-T02): every symbol with its glyph, searched by name or by the glyph
// itself. A click, or Enter in the search box for the first match, closes the dialog and passes the
// symbol's name to `insert`; the editor turns it into `sym.<name>` or `#sym.<name>` for the cursor's
// place. The data is the same lazy chunk as `sym.` completion. Names and glyphs go in as textContent.

type Picker = { dialog: HTMLDialogElement; search: HTMLInputElement; filter(query: string): void };
let picker: Picker | null = null;
let onInsert: (name: string) => void = () => undefined;

async function build(): Promise<Picker> {
  const symbols = (await import('../editor/symbols.json')).default as [string, string][];
  const dialog = document.createElement('dialog');
  dialog.dataset.testid = 'dialog-symbols';
  dialog.setAttribute('aria-labelledby', 'symbols-title');
  dialog.innerHTML =
    '<div class="dialog-header"><h2 id="symbols-title">Insert symbol</h2>' +
    '<button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>' +
    '<input type="search" class="symbols-search" aria-label="Search symbols" placeholder="Search by name" autocomplete="off" />' +
    '<p class="symbols-count" aria-live="polite"></p><ul class="symbols-grid"></ul>';
  document.body.append(dialog);
  const search = dialog.querySelector('input') as HTMLInputElement;
  const count = dialog.querySelector('.symbols-count') as HTMLElement;
  const grid = dialog.querySelector('ul') as HTMLUListElement;
  dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());

  const choose = (name: string) => {
    dialog.close();
    onInsert(name);
  };
  const items = symbols.map(([name, glyph]) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'symbol-item';
    button.title = name;
    const shown = document.createElement('span');
    shown.className = 'symbol-glyph';
    shown.setAttribute('aria-hidden', 'true');
    shown.textContent = glyph;
    const label = document.createElement('span');
    label.className = 'symbol-name';
    label.textContent = name;
    button.append(shown, label);
    button.addEventListener('click', () => choose(name));
    item.append(button);
    return { item, name, lower: name.toLowerCase(), glyph };
  });
  grid.append(...items.map(i => i.item));

  const filter = (query: string) => {
    const q = query.trim().toLowerCase();
    let shown = 0;
    for (const i of items) {
      const match = q === '' || i.lower.includes(q) || i.glyph === query.trim();
      i.item.hidden = !match;
      if (match) shown += 1;
    }
    count.textContent = shown === 0 ? 'No symbols match.' : `${shown} ${shown === 1 ? 'symbol' : 'symbols'}`;
  };
  search.addEventListener('input', () => filter(search.value));
  search.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = items.find(i => !i.item.hidden);
    if (first) choose(first.name);
  });
  return { dialog, search, filter };
}

export async function openSymbolPicker(insert: (text: string) => void): Promise<void> {
  onInsert = insert;
  picker ??= await build();
  picker.search.value = '';
  picker.filter('');
  if (!picker.dialog.open) picker.dialog.showModal();
  picker.search.focus();
}
