import { describe, expect, it, vi } from 'vitest';
import type { EngineClient } from './client';
import { createRestartableEngine } from './restartable';

function fake(name: string) {
  const progress: ((p: { phase: 'engine'; loaded: number; total: number }) => void)[] = [];
  const client = {
    ready: Promise.resolve({ typstVersion: name }),
    onProgress: vi.fn((cb: (typeof progress)[number]) => { progress.push(cb); return () => { progress.splice(progress.indexOf(cb), 1); }; }),
    openProject: vi.fn(), updateFile: vi.fn(), removeFile: vi.fn(), addPackage: vi.fn(), dispose: vi.fn(),
    compile: vi.fn(async () => ({ ok: true, ms: 1, pages: [], diagnostics: [], missingPackages: [] })),
  } as unknown as EngineClient;
  return { client, progress };
}

describe('restartable engine', () => {
  it('delegates to the current client and swaps it on restart', async () => {
    const made = [fake('one'), fake('two')];
    let n = 0;
    const engine = createRestartableEngine(() => made[n++]!.client);
    expect((await engine.ready).typstVersion).toBe('one');
    engine.updateFile({ path: 'a.typ', text: 'x' });
    expect(made[0]!.client.updateFile).toHaveBeenCalled();

    const heard: number[] = [];
    engine.onProgress(p => heard.push(p.loaded));
    made[0]!.progress[0]!({ phase: 'engine', loaded: 1, total: 2 });
    engine.restart();
    expect(made[0]!.client.dispose).toHaveBeenCalled();
    expect((await engine.ready).typstVersion).toBe('two');
    made[1]!.progress[0]!({ phase: 'engine', loaded: 2, total: 2 });
    expect(heard).toEqual([1, 2]);
    await engine.compile('main.typ');
    expect(made[1]!.client.compile).toHaveBeenCalledWith('main.typ');
    const pkg = { spec: 'preview/hello/0.1.0', tarGz: new ArrayBuffer(1) };
    engine.addPackage(pkg);
    expect(made[1]!.client.addPackage).toHaveBeenCalledWith(pkg);
  });
});
