// Errors the project store throws (index §4), so the app can tell a name clash, a missing file and a
// full disk apart from other failures. The name is set because minified builds rename classes.

export class PathExistsError extends Error {
  override name = 'PathExistsError';
}

export class NotFoundError extends Error {
  override name = 'NotFoundError';
}

export class StorageFullError extends Error {
  override name = 'StorageFullError';
}

// A full disk as the store reports it, or as IndexedDB throws it where the store isn't in between.
export function isStorageFull(err: unknown): boolean {
  return err instanceof StorageFullError || (err instanceof DOMException && err.name === 'QuotaExceededError');
}
