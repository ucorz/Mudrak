import { describe, expect, it } from 'vitest';
import { headerHtml } from './chrome';

describe('chrome', () => {
  it('headerHtml shows Mudrak, the ucorz mark, the links and the theme switch', () => {
    const h = headerHtml();
    for (const text of [
      'Mudrak', 'brand/ucorz.svg', 'https://u77w41.github.io/resume/', 'https://u77w41.github.io/support-my-work/',
      'Gati-chitra', 'Diff Checker', 'ANURUP', 'data-testid="theme-switch"',
    ]) expect(h).toContain(text);
    expect(h).not.toContain('<script');
  });

  it('headerHtml renders Install visible (the install prompt hides it when installed) and Help visible (M4-T05)', () => {
    const h = headerHtml();
    expect(h).toMatch(/<button[^>]*id="btn-install"/);
    expect(h).not.toMatch(/<button[^>]*id="btn-install"[^>]*\shidden[\s>]/);
    expect(h).toMatch(/<button[^>]*id="btn-help"/);
    expect(h).not.toMatch(/<button[^>]*id="btn-help"[^>]*\shidden[\s>]/);
  });

  it('headerHtml labels the brand link and keeps no trace of the old name', () => {
    const h = headerHtml();
    expect(h).toContain('aria-label="Mudrak home"');
    expect(h).not.toContain('Gati Chitra');
    expect(h).not.toContain('Gati-chitra home');
    expect(h).not.toContain('Gati-chitra as an app');
  });
});
