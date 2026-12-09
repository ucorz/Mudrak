import { expect, type Page } from '@playwright/test';
import { SETTINGS_KEYS } from '../../src/core/constants';
import type { ProjectStore } from '../../src/storage/project-store';

// Projects for the Explorer's e2e tests, stored through the test hook (?e2e=1, index §5).
export type Hook = { store: ProjectStore; booted: Promise<void> };
export const item = (page: Page, path: string) => page.locator(`[data-testid="tree-item"][data-path="${path}"]`);

// Stores a project, and when `open` is set, makes it the current one and reloads into it. The hook
// is read again after `booted`: each handle the app adds replaces window.__mudrak.
export async function addProject(page: Page, name: string, files: Record<string, string>, folders: string[] = [], open = true): Promise<void> {
  await page.evaluate(async ({ name, files, folders, key, open }) => {
    await (window as unknown as { __mudrak: Hook }).__mudrak.booted;
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    const project = await hook.store.createProject({
      name, origin: 'new', mainFile: 'main.typ', folders, files: Object.entries(files).map(([path, text]) => ({ path, text })),
    });
    if (open) localStorage.setItem(key, project.id);
  }, { name, files, folders, key: SETTINGS_KEYS.currentProject, open });
  if (open) {
    await page.reload();
    await expect(item(page, 'main.typ')).toBeVisible();
  }
}

export async function openWith(page: Page, files: Record<string, string>, name = 'Test', folders: string[] = []): Promise<void> {
  await page.goto('./?e2e=1');
  await addProject(page, name, files, folders);
}

// The current project's stored files, path → text ('' for a binary file).
export async function storedFiles(page: Page): Promise<Record<string, string>> {
  return page.evaluate(async key => {
    const hook = (window as unknown as { __mudrak: Hook }).__mudrak;
    const files = await hook.store.listFiles(localStorage.getItem(key) ?? '');
    return Object.fromEntries(files.map(f => [f.path, f.text ?? '']));
  }, SETTINGS_KEYS.currentProject);
}

// The types of the Blobs the page downloads, in order: a user file must go out as
// application/octet-stream (spec §12.2 item 3).
export async function recordDownloadTypes(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const types: string[] = [];
    (window as unknown as { __downloadTypes: string[] }).__downloadTypes = types;
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      if (obj instanceof Blob) types.push(obj.type);
      return create(obj);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __downloadTypes: string[] }).__downloadTypes);
}
