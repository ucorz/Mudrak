// The packages a project needs, with the ones those need in turn, breadth-first (spec §6.4). The
// caller says how to load one spec; this stops at the project's limits.
export async function resolveClosure(roots: string[], deps: {
  load(spec: string): Promise<{ imports: string[]; bytes: number }>;
  maxPackages: number; maxBytes: number;
}): Promise<{ specs: string[]; bytes: number; stoppedAt?: 'packages' | 'bytes' }> {
  const seen = new Set(roots);
  const queue = [...seen];
  const specs: string[] = [];
  let bytes = 0;
  for (let i = 0; i < queue.length; i++) {
    if (specs.length >= deps.maxPackages) return { specs, bytes, stoppedAt: 'packages' };
    const loaded = await deps.load(queue[i]);
    if (bytes + loaded.bytes > deps.maxBytes) return { specs, bytes, stoppedAt: 'bytes' };
    bytes += loaded.bytes;
    specs.push(queue[i]);
    for (const spec of loaded.imports) {
      if (!seen.has(spec)) { seen.add(spec); queue.push(spec); }
    }
  }
  return { specs, bytes };
}
