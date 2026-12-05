import { SETTINGS_KEYS, TEXT_EXT, TIMING } from '../core/constants';
import type { FileEntry, NewFile, Project } from '../core/types';
import type { EngineFile } from '../engine/protocol';
import type { ProjectStore } from '../storage/project-store';
import { getSetting, setSetting } from './settings';

// First run and later visits (spec §9.5, §7.1): open the project used last, or create "Academic
// Paper" from the built-in template, and save every edit locally a moment after the last keystroke.

interface TemplateEntry { id: string; name: string; main: string; files: string[] }
export interface OpenedProject { project: Project; files: FileEntry[] }

const TEMPLATE_ID = 'academic-paper';
// Used only if the template can't be fetched, so the first screen still has a document.
const FALLBACK: NewFile[] = [{ path: 'main.typ', text: '= Untitled\n\nStart writing here.\n' }];

const isText = (path: string) => (TEXT_EXT as readonly string[]).includes(path.slice(path.lastIndexOf('.') + 1).toLowerCase());

export async function fetchTemplate(base: string, id = TEMPLATE_ID): Promise<{ name: string; main: string; files: NewFile[] }> {
  const get = async (path: string) => {
    const res = await fetch(new URL(path, base));
    if (!res.ok) throw new Error(`Template file ${path} not found (HTTP ${res.status}).`);
    return res;
  };
  const index = (await (await get('templates/index.json')).json()) as TemplateEntry[];
  const entry = index.find(t => t.id === id);
  if (!entry) throw new Error(`No template ${id}.`);
  const files = await Promise.all(entry.files.map(async (path): Promise<NewFile> => {
    const res = await get(`templates/${entry.id}/${path}`);
    return isText(path) ? { path, text: await res.text() } : { path, blob: await res.blob() };
  }));
  return { name: entry.name, main: entry.main, files };
}

export async function openStartupProject(store: ProjectStore, base: string): Promise<OpenedProject> {
  const lastId = getSetting(SETTINGS_KEYS.currentProject);
  const last = lastId ? await store.getProject(lastId) : undefined;
  if (last && last.trashedAt === undefined) return { project: last, files: await store.listFiles(last.id) };

  const template = await fetchTemplate(base).catch(() => null);
  const project = template
    ? await store.createProject({ name: template.name, origin: 'template', mainFile: template.main, files: template.files })
    : await store.createProject({ name: 'Untitled', origin: 'new', mainFile: 'main.typ', files: FALLBACK });
  setSetting(SETTINGS_KEYS.currentProject, project.id);
  return { project, files: await store.listFiles(project.id) };
}

// Without storage (a browser that blocks IndexedDB) the template is opened unsaved.
export async function openUnsaved(base: string): Promise<{ name: string; mainFile: string; files: NewFile[] }> {
  const template = await fetchTemplate(base).catch(() => null);
  return template ? { name: template.name, mainFile: template.main, files: template.files } : { name: 'Untitled', mainFile: 'main.typ', files: FALLBACK };
}

export async function engineFilesOf(files: { path: string; text?: string; blob?: Blob }[]): Promise<EngineFile[]> {
  return Promise.all(files.map(async f => (f.text !== undefined ? { path: f.path, text: f.text } : { path: f.path, bytes: await (f.blob ?? new Blob([])).arrayBuffer() })));
}

export interface Autosave { change(text: string): void; flush(): Promise<void> }

// Saves the latest text TIMING.autosaveMs after the last change (spec §7.1). Saves never overlap: a
// change during a save is written right after it, so the last text always wins.
export function createAutosave(save: (text: string) => Promise<unknown>, on: { saved(): void; failed(err: unknown): void }): Autosave {
  let latest: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();

  const run = (): Promise<void> => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    saving = saving.then(async () => {
      const text = latest;
      if (text === null) return;
      latest = null;
      try {
        await save(text);
        if (latest === null) on.saved();
      } catch (err) {
        on.failed(err);
      }
    });
    return saving;
  };

  return {
    change(text) {
      latest = text;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { void run(); }, TIMING.autosaveMs);
    },
    flush: run,
  };
}
