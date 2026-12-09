import { describe, expect, it } from 'vitest';
import { symbolInsertText } from './symbol-insert';

describe('symbolInsertText', () => {
  it('needs a # in markup', () => {
    expect(symbolInsertText('Text ', 'arrow.r')).toBe('#sym.arrow.r');
  });

  it('needs no # inside math', () => {
    expect(symbolInsertText('$ a ', 'arrow.r')).toBe('sym.arrow.r');
  });

  it('needs no second # right after one', () => {
    expect(symbolInsertText('#', 'arrow.r')).toBe('sym.arrow.r');
  });

  it('needs a # after closed math', () => {
    expect(symbolInsertText('$a$ and ', 'alpha')).toBe('#sym.alpha');
  });

  it('does not count an escaped dollar', () => {
    expect(symbolInsertText('costs \\$5 ', 'alpha')).toBe('#sym.alpha');
    expect(symbolInsertText('$ \\$ ', 'alpha')).toBe('sym.alpha');
  });
});
