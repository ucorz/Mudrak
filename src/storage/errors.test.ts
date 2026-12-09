import { describe, expect, it } from 'vitest';
import { isStorageFull, NotFoundError, StorageFullError } from './errors';

// The app shows MSG.storageFull for a full disk, whether the store translated the browser's error or
// it came straight from IndexedDB (M1's first-visit path).
describe('isStorageFull', () => {
  it('knows both forms of a full disk', () => {
    expect(isStorageFull(new StorageFullError('full'))).toBe(true);
    expect(isStorageFull(new DOMException('The quota has been exceeded.', 'QuotaExceededError'))).toBe(true);
  });

  it('is false for anything else', () => {
    expect(isStorageFull(new NotFoundError('x'))).toBe(false);
    expect(isStorageFull(new DOMException('blocked', 'SecurityError'))).toBe(false);
    expect(isStorageFull(new Error('QuotaExceededError'))).toBe(false);
    expect(isStorageFull(null)).toBe(false);
  });
});
