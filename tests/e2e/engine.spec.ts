import type { Page } from '@playwright/test';
import { expect, test } from '../support/csp';
import { ENGINE } from '../../src/core/constants';

// Drives the real engine through window.__mudrak.engine (src/app/test-hook.ts, ?e2e=1).
// The first test in a worker downloads and compiles the 30 MB compiler, so the timeout is generous.
test.describe.configure({ timeout: 120_000 });

interface Files { [path: string]: string }

async function compile(page: Page, files: Files, mainFile = 'main.typ') {
  return page.evaluate(async ({ files, mainFile }) => {
    const hook = (window as unknown as { __mudrak: { engine: import('../../src/engine/client').EngineClient; booted: Promise<void> } }).__mudrak;
    await hook.booted;
    await hook.engine.ready;
    // SVG images go in as bytes, as the app sends binary files, so mapShadow and the transfer run too.
    const entries = Object.entries(files).map(([path, text]) =>
      path.endsWith('.svg') ? { path, bytes: new TextEncoder().encode(text).buffer } : { path, text });
    hook.engine.openProject({ mainFile, files: entries });
    return hook.engine.compile(mainFile);
  }, { files, mainFile });
}

test.beforeEach(async ({ page }) => {
  await page.goto('./?e2e=1');
});

test('compiles hello world', async ({ page }) => {
  const result = await compile(page, { 'main.typ': 'Hello, world!' });
  expect(result.ok).toBe(true);
  expect(result.diagnostics).toEqual([]);
  expect(result.pages).toHaveLength(1);
  expect(result.pages[0].width).toBeCloseTo(595.28, 0);
  expect(result.pages[0].height).toBeCloseTo(841.89, 0);
});

test('reports a diagnostic', async ({ page }) => {
  const result = await compile(page, { 'main.typ': '#let x =' });
  expect(result.ok).toBe(false);
  const errors = result.diagnostics.filter(d => d.severity === 'error');
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatchObject({ path: 'main.typ', line: 1 });
});

test('sys.version matches ENGINE', async ({ page }) => {
  const value = await page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: { engine: import('../../src/engine/client').EngineClient; booted: Promise<void> } }).__mudrak;
    await hook.booted;
    await hook.engine.ready;
    hook.engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text: '#metadata(str(sys.version)) <v>' }] });
    return hook.engine.query('main.typ', '<v>', 'value');
  });
  expect(Array.isArray(value) ? value[0] : value).toBe(ENGINE.typstVersion);
});

test('multi-file VFS', async ({ page }) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="#34495e"/></svg>';
  const result = await compile(page, {
    'main.typ': '#include "chapters/a.typ"\n#image("img/x.svg", width: 2cm)\n#image("/img/x.svg", width: 1cm)',
    'chapters/a.typ': '= Chapter A\nText from another file.',
    'img/x.svg': svg,
  });
  expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  expect(result.ok).toBe(true);
  expect(result.pages.length).toBeGreaterThanOrEqual(1);
});

test('keeps warnings on a successful compile', async ({ page }) => {
  const result = await compile(page, { 'main.typ': 'Hi **' });
  expect(result.ok).toBe(true);
  expect(result.diagnostics).toEqual([expect.objectContaining({ severity: 'warning', path: 'main.typ', line: 1 })]);
});

test('updateFile and removeFile change the next compile', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const hook = (window as unknown as { __mudrak: { engine: import('../../src/engine/client').EngineClient; booted: Promise<void> } }).__mudrak;
    await hook.booted;
    const engine = hook.engine;
    await engine.ready;
    engine.openProject({ mainFile: 'main.typ', files: [{ path: 'main.typ', text: '#include "a.typ"' }, { path: 'a.typ', text: 'A' }] });
    const first = await engine.compile('main.typ');
    engine.removeFile('a.typ');
    const second = await engine.compile('main.typ');
    engine.updateFile({ path: 'a.typ', text: '#nope' });
    const third = await engine.compile('main.typ');
    return [first, second, third].map(r => ({
      ok: r.ok,
      errors: r.diagnostics.filter(d => d.severity === 'error').map(d => `${d.path}:${d.message}`),
    }));
  });
  expect(results[0]).toEqual({ ok: true, errors: [] });
  expect(results[1].ok).toBe(false);
  expect(results[2]).toEqual({ ok: false, errors: ['a.typ:unknown variable: nope'] });
});
