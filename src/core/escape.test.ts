import { describe, expect, it } from 'vitest';
import { escapeXml } from './escape';

describe('escapeXml', () => {
  it('escapes the five XML special characters', () => {
    expect(escapeXml('<a href="x">&\'</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;');
  });
});
