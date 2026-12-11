// A LockManager that follows the Web Locks rules this app uses: `ifAvailable` gets null when the
// lock is taken, `steal` takes it anyway and the old holder's request rejects with AbortError, a
// plain request waits in line, and a lock is held until its callback's promise settles.
export function fakeLocks(): LockManager & { names(): string[] } {
  const held = new Map<string, () => void>();
  const waiting = new Map<string, (() => void)[]>();
  const grant = (name: string, callback: (lock: Lock | null) => unknown): Promise<unknown> => new Promise<unknown>((resolve, reject) => {
    const abort = () => { held.delete(name); reject(new DOMException('The lock was stolen.', 'AbortError')); };
    held.set(name, abort);
    Promise.resolve(callback({ name, mode: 'exclusive' } as Lock)).then(value => {
      if (held.get(name) === abort) {
        held.delete(name);
        waiting.get(name)?.shift()?.();
      }
      resolve(value);
    }, reject);
  });
  const request = ((name: string, optionsOrCallback: LockOptions | ((lock: Lock | null) => unknown), maybeCallback?: (lock: Lock | null) => unknown) => {
    const options = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback;
    const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback!;
    if (held.has(name) && !options.steal) {
      if (options.ifAvailable) return Promise.resolve(callback(null));
      return new Promise<unknown>(resolve => {
        waiting.set(name, [...(waiting.get(name) ?? []), () => resolve(grant(name, callback))]);
      });
    }
    held.get(name)?.();
    return grant(name, callback);
  }) as LockManager['request'];
  return { request, query: async () => ({ held: [], pending: [] }), names: () => [...held.keys()] };
}
