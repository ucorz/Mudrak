import { buildOutline, type Heading } from '../../core/outline';

// The Outline pane (spec §9.2, §10, M4-T03): the project's headings from the main file through its
// includes, indented by level, from the texts in memory. A click opens the heading's file and moves
// the cursor to its line. The list is only rebuilt when the headings change, so a compile while the
// keyboard is in the list keeps its place. Heading texts go in as textContent.

export interface OutlineSource {
  mainFile(): string;
  text(path: string): string | undefined;
  jump(path: string, line: number): void;
}

const key = (headings: Heading[]) => headings.map(h => `${h.path}\u0000${h.line}\u0000${h.level}\u0000${h.text}`).join('\u0001');

export function mountOutline(pane: HTMLElement, source: OutlineSource): { refresh(): void } {
  const empty = document.createElement('p');
  empty.className = 'explorer-later';
  empty.textContent = 'No headings yet. A line that starts with = is a heading.';
  const list = document.createElement('ul');
  list.className = 'outline-list';
  list.setAttribute('aria-label', 'Headings');
  pane.replaceChildren(empty, list);
  let shown: string | null = null;

  const item = (heading: Heading) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'outline-item';
    button.style.setProperty('--outline-depth', String(Math.min(heading.level, 6) - 1));
    button.textContent = heading.text;
    button.title = `${heading.path}, line ${heading.line}`;
    button.addEventListener('click', () => source.jump(heading.path, heading.line));
    li.append(button);
    return li;
  };

  return {
    refresh() {
      const headings = buildOutline(source.mainFile(), path => source.text(path));
      const next = key(headings);
      if (next === shown) return;
      shown = next;
      empty.hidden = headings.length > 0;
      list.replaceChildren(...headings.map(item));
    },
  };
}
