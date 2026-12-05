import { countWords } from '../core/words';

// The status bar under the editor (spec §10): Ln/Col, approximate words, Typst version and compile
// time. The save state comes with project storage (M1-T10) and the offline state in M3-T02.

export interface StatusApi {
  setCursor(line: number, col: number): void;
  setText(text: string): void;
  setTypst(version: string): void;
  setCompileMs(ms: number): void;
  setSave(text: string): void;
}

const WORDS_EVERY_MS = 1000;

export function mountStatus(bar: HTMLElement): StatusApi {
  const item = (name: string) => {
    const el = bar.querySelector<HTMLElement>(`[data-testid="status-${name}"]`);
    if (!el) throw new Error(`status: status-${name} is missing`);
    return el;
  };
  const cursor = item('cursor');
  const words = item('words');
  const typst = item('typst');
  const compile = item('compile');
  const save = item('save');

  // Counting words reads the whole document, so it runs at most once a second while typing.
  let latest = '';
  let changed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const showWords = () => {
    const n = countWords(latest);
    words.textContent = `≈ ${n} ${n === 1 ? 'word' : 'words'}`;
  };
  const tick = () => {
    timer = null;
    if (!changed) return;
    changed = false;
    showWords();
    timer = setTimeout(tick, WORDS_EVERY_MS);
  };

  return {
    setCursor(line, col) {
      cursor.textContent = `Ln ${line}, Col ${col}`;
    },
    setText(text) {
      latest = text;
      if (timer !== null) {
        changed = true;
        return;
      }
      showWords();
      timer = setTimeout(tick, WORDS_EVERY_MS);
    },
    setTypst(version) {
      typst.textContent = `Typst ${version}`;
    },
    setCompileMs(ms) {
      compile.textContent = `${ms} ms`;
    },
    setSave(text) {
      save.textContent = text;
    },
  };
}
