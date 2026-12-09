import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openMudrakDb } from '../storage/db';
import { createIdbStore } from '../storage/idb-store';
import { saveEditorImage } from './import-ui';

// Images pasted into the editor (spec §7.2). Review M2-R: two pasted in the same second had the
// same name, and the second replaced the first.
describe('saveEditorImage', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('numbers a second image pasted in the same second instead of replacing the first', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 5, 9, 7, 3));
    const store = createIdbStore(await openMudrakDb(`mudrak-paste-${Math.random()}`));
    const project = await store.createProject({ name: 'P', origin: 'new', mainFile: 'main.typ', files: [{ path: 'main.typ', text: '' }] });
    const png = (byte: number) => new File([new Uint8Array([byte])], 'image.png', { type: 'image/png' });
    expect(await saveEditorImage(store, project.id, 'main.typ', png(1))).toBe('#image("assets/pasted-20261205-090703.png")');
    expect(await saveEditorImage(store, project.id, 'main.typ', png(2))).toBe('#image("assets/pasted-20261205-090703 (2).png")');
    const files = await store.listFiles(project.id);
    expect(files.filter(f => f.path.startsWith('assets/')).map(f => f.path).sort()).toEqual(['assets/pasted-20261205-090703 (2).png', 'assets/pasted-20261205-090703.png']);
  });
});
