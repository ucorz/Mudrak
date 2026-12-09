import { describe, expect, it } from 'vitest';
import { resolveClosure } from './package-closure';

const A = '@preview/a:1.0.0';
const B = '@preview/b:1.0.0';
const C = '@preview/c:1.0.0';
const graph = (edges: Record<string, string[]>, bytes = 10) => ({
  load: async (spec: string) => ({ imports: edges[spec] ?? [], bytes }),
});

describe('resolveClosure', () => {
  it('walks breadth-first and visits each spec once', async () => {
    const calls: string[] = [];
    const deps = graph({ [A]: [B, C], [B]: [C] });
    const result = await resolveClosure([A], {
      load: spec => { calls.push(spec); return deps.load(spec); }, maxPackages: 50, maxBytes: 1000,
    });
    expect(result).toEqual({ specs: [A, B, C], bytes: 30 });
    expect(calls).toEqual([A, B, C]);
  });

  it('ends on a cycle', async () => {
    expect((await resolveClosure([A], { ...graph({ [A]: [B], [B]: [A] }), maxPackages: 50, maxBytes: 1000 })).specs).toEqual([A, B]);
  });

  it('stops at maxPackages', async () => {
    const result = await resolveClosure([A], { ...graph({ [A]: [B, C] }), maxPackages: 2, maxBytes: 1000 });
    expect(result.specs).toHaveLength(2);
    expect(result.stoppedAt).toBe('packages');
  });

  it('stops at maxBytes', async () => {
    const result = await resolveClosure([A], { ...graph({ [A]: [B, C] }), maxPackages: 50, maxBytes: 25 });
    expect(result.stoppedAt).toBe('bytes');
    expect(result.bytes).toBeLessThanOrEqual(25);
  });
});
