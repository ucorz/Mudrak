// The command palette's commands (spec §9.2, M4-T04). Each feature registers its own when it mounts;
// the palette lists them. Kept tiny, since it loads with the page; the palette itself is lazy.

export interface Command { id: string; title: string; shortcut?: string; run(): void | Promise<void> }

// What quick open and find in project read: the project's paths, the texts in memory, and a way to
// open a file at a place. main.ts sets it once the project is open.
export interface Workspace {
  files(): string[];
  texts(): { path: string; text: string }[];
  open(path: string, line?: number, col?: number): void;
}

const commands = new Map<string, Command>();
let current: Workspace | null = null;

export function registerCommand(c: Command): void {
  commands.set(c.id, c);
}

export function listCommands(): Command[] {
  return [...commands.values()];
}

export function setWorkspace(w: Workspace): void {
  current = w;
}

export function workspace(): Workspace | null {
  return current;
}
