// A dialog whose code loads when it is first opened (spec §13: only the shell loads up front, and
// dialogs are lazy). The first opening loads and builds it; later ones reuse it. A failed load (say,
// offline before the chunk was cached) is reported and tried again on the next opening.
export function lazyOpen<T extends { open(): void }>(load: () => Promise<T>, failed?: (err: unknown) => void): () => void {
  let ready: Promise<T> | null = null;
  return () => {
    ready ??= load();
    ready.then(dialog => dialog.open(), (err: unknown) => {
      ready = null;
      failed?.(err);
    });
  };
}
