import { describe, expect, it } from 'vitest';
import { imageExtension, pastedImageName } from './paste-image';

// A pasted or dropped image is saved under assets/ with the time in its name (spec §7.2).
describe('pastedImageName', () => {
  it('uses the local date and time', () => {
    expect(pastedImageName(new Date(2026, 11, 5, 9, 7, 3), 'png')).toBe('assets/pasted-20261205-090703.png');
  });
});

describe('imageExtension', () => {
  it('knows the image types Typst can show, and nothing else', () => {
    expect(imageExtension('image/png')).toBe('png');
    expect(imageExtension('image/jpeg')).toBe('jpg');
    expect(imageExtension('image/gif')).toBe('gif');
    expect(imageExtension('image/svg+xml')).toBe('svg');
    expect(imageExtension('image/webp')).toBe('webp');
    expect(imageExtension('text/plain')).toBeNull();
    expect(imageExtension('image/x-icon')).toBeNull();
  });
});
