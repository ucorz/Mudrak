import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The ucorz landing page (spec §3.1, §18; M6-T06), built here for the owner to copy into the
// repository ucorz/ucorz.github.io: static, script-free, and dark from prefers-color-scheme alone.
const DIR = 'docs/landing';
const POLICY = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";
const read = (file: string) => readFileSync(`${DIR}/${file}`, 'utf8');

describe('the landing page', () => {
  it('has no script and no event handler attribute', () => {
    const html = read('index.html');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
  });

  it('has the exact policy as the first element in <head>', () => {
    const first = /<head>\s*(<[^>]+>)/i.exec(read('index.html'))?.[1];
    expect(first).toBe(`<meta http-equiv="Content-Security-Policy" content="${POLICY}">`);
  });

  it('links Mudrak and its privacy page', () => {
    const html = read('index.html');
    expect(html).toContain('href="https://ucorz.github.io/Mudrak/"');
    expect(html).toContain('href="https://ucorz.github.io/Mudrak/privacy.html"');
  });

  it('publishes as plain files, dark by the system setting, with nothing from elsewhere', () => {
    expect(existsSync(`${DIR}/.nojekyll`)).toBe(true);
    expect(read('ucorz.svg')).toBe(readFileSync('public/brand/ucorz.svg', 'utf8'));
    const css = read('style.css');
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)/);
    expect(css).not.toMatch(/@import|url\(\s*["']?http/i);
  });
});
