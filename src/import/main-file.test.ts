import { describe, expect, it } from 'vitest';
import { detectMainFile } from './main-file';

// Spec §7.1, main-file detection on import, rules 1–5 (rule 6: nothing, and the Explorer asks).
describe('detectMainFile', () => {
  it('prefers main.typ at the root', () => {
    expect(detectMainFile(['main.typ', 'a.typ'])).toBe('main.typ');
  });

  it('takes the only root .typ file', () => {
    expect(detectMainFile(['paper.typ', 'img/x.png'])).toBe('paper.typ');
  });

  it('takes the first root .typ file A–Z', () => {
    expect(detectMainFile(['b.typ', 'a.typ'])).toBe('a.typ');
    expect(detectMainFile(['Zed.typ', 'alpha.typ'])).toBe('alpha.typ');
  });

  it('falls back to a .typ file in a folder', () => {
    expect(detectMainFile(['src/x.typ'])).toBe('src/x.typ');
  });

  it("follows typst.toml's [template] table", () => {
    const toml = '[package]\nname = "t"\nentrypoint = "lib.typ"\n\n[template]\npath = "template"\nentrypoint = "main.typ"\n';
    expect(detectMainFile(['lib.typ', 'template/main.typ', 'typst.toml'], toml)).toBe('template/main.typ');
  });

  it("ignores the [package] entrypoint and a template file that isn't there", () => {
    // Using the [package] entrypoint would give b.typ; A–Z gives a.typ.
    expect(detectMainFile(['a.typ', 'b.typ', 'typst.toml'], '[package]\nentrypoint = "b.typ"\n')).toBe('a.typ');
    const toml = '[package]\nentrypoint = "b.typ"\n[template]\npath = "./tpl/"\nentrypoint = "missing.typ"\n';
    expect(detectMainFile(['a.typ', 'b.typ', 'typst.toml'], toml)).toBe('a.typ');
    expect(detectMainFile(['a.typ', 'tpl/start.typ'], '[template]\npath = "./tpl/"\nentrypoint = "start.typ"\n')).toBe('tpl/start.typ');
  });

  it('takes the shallowest .typ file, then A–Z', () => {
    expect(detectMainFile(['src/b.typ', 'src/a/c.typ'])).toBe('src/b.typ');
  });

  it('finds nothing without a .typ file', () => {
    expect(detectMainFile([])).toBeNull();
    expect(detectMainFile(['img/x.png'])).toBeNull();
  });
});
