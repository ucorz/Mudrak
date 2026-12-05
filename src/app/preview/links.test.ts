import { describe, expect, it } from 'vitest';
import { classifyHref, parseLocation } from './links';

describe('classifyHref', () => {
  it.each(['javascript:alert(1)', 'JavaScript:x', ' javascript:x', 'data:text/html,x', 'vbscript:x', 'file:///etc', '/relative'])(
    'blocks %j', href => {
      expect(classifyHref(href)).toBe('blocked');
    });

  it.each(['https://typst.app', 'http://a.b', 'mailto:a@b.c'])('opens %j outside', href => {
    expect(classifyHref(href)).toBe('external');
  });

  it('keeps #loc-12 inside the preview', () => {
    expect(classifyHref('#loc-12')).toBe('internal');
  });

  it('blocks an empty or malformed link', () => {
    expect(classifyHref('')).toBe('blocked');
    expect(classifyHref('https://')).toBe('blocked');
  });
});

describe('parseLocation', () => {
  it('reads the page and position of a location link', () => {
    expect(parseLocation('#loc-2x70.86614x70.86614')).toEqual({ page: 1, x: 70.86614, y: 70.86614 });
  });

  it('reads a page-only location', () => {
    expect(parseLocation('#loc-12')).toEqual({ page: 11, x: 0, y: 0 });
  });

  it('ignores anything else', () => {
    expect(parseLocation('#')).toBeNull();
    expect(parseLocation('#loc-0')).toBeNull();
    expect(parseLocation('#loc-2xax1')).toBeNull();
  });
});
