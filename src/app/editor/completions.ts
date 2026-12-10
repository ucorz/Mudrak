import { autocompletion, type Completion, type CompletionSource } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import { completionContextAt, pathCandidates } from './complete-context';
import { snippetsAt } from './snippets';

// Autocomplete for Typst (spec §9.1, M4-T01): project paths, package specs, sym.* names and snippets,
// from one source. The editor loads this chunk lazily, with the language.

// The palette's "Show completions" (M4-T11) opens the list through this chunk, so the editor's own
// chunk doesn't take in @codemirror/autocomplete.
export { startCompletion } from '@codemirror/autocomplete';

// `symbols` gives [name, character] pairs; without it they come from the generated symbol data.
export interface CompletionDeps {
  files(): string[];
  currentFile(): string;
  packageSpecs(): Promise<string[]>;
  symbols?(): Promise<[string, string][]>;
}

const az = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// The package list is read from storage, where a WebKit private window keeps each package as bytes
// that every read copies, and the source runs on each keystroke: one read serves the next 5 s.
const PACKAGE_LIST_MS = 5000;

// Each spec once, A–Z. A failed read offers no packages; the paths still show.
async function packageOptions(specs: Promise<string[]>, prefix: string): Promise<Completion[]> {
  return [...new Set(await specs)].filter(spec => spec.startsWith(prefix)).sort(az).map(label => ({ label, type: 'namespace' }));
}

// The symbol data (M4-T02) is a lazy chunk of its own, loaded the first time `sym.` is typed.
const loadSymbols = () => import('./symbols.json').then(m => m.default as [string, string][]);

async function symbolOptions(deps: CompletionDeps, prefix: string): Promise<Completion[]> {
  const symbols = await (deps.symbols ?? loadSymbols)().catch(() => []);
  return symbols.filter(([name]) => name.startsWith(prefix)).map(([label, detail]) => ({ label, detail, type: 'constant' }));
}

export function typstCompletions(deps: CompletionDeps): CompletionSource {
  let read: { at: number; specs: Promise<string[]> } | null = null;
  const packageSpecs = () => {
    const now = Date.now();
    if (!read || now - read.at > PACKAGE_LIST_MS) read = { at: now, specs: deps.packageSpecs().catch(() => []) };
    return read.specs;
  };
  return async context => {
    const line = context.state.doc.lineAt(context.pos);
    const col = context.pos - line.from;
    const ctx = completionContextAt(line.text, col, line.from);
    if (ctx.kind === 'none') return snippetsAt(line.text.slice(0, col), context.pos, context.explicit);
    let options: Completion[];
    if (ctx.kind === 'path') {
      const paths = pathCandidates(ctx.prefix, deps.files(), deps.currentFile(), ctx.fn).map(label => ({ label, type: 'variable' }));
      // `#import "` takes a package as well as a file.
      options = ctx.fn === 'import' ? [...(await packageOptions(packageSpecs(), ctx.prefix)), ...paths] : paths;
    } else {
      options = ctx.kind === 'package' ? await packageOptions(packageSpecs(), ctx.prefix) : await symbolOptions(deps, ctx.prefix);
    }
    return options.length > 0 ? { from: ctx.from, options } : null;
  };
}

export function typstAutocomplete(deps: CompletionDeps): Extension {
  return autocompletion({ override: [typstCompletions(deps)] });
}
