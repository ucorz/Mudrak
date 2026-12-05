import { describe, expect, it } from 'vitest';
import { setupSplitter } from './splitter';

type Listener = (e: unknown) => void;

function fakeHandle() {
  const attrs = new Map<string, string>();
  const listeners = new Map<string, Listener[]>();
  const handle = {
    setAttribute: (k: string, v: string) => { attrs.set(k, v); },
    getAttribute: (k: string) => attrs.get(k) ?? null,
    addEventListener: (type: string, fn: Listener) => { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    removeEventListener: (type: string, fn: Listener) => {
      listeners.set(type, (listeners.get(type) ?? []).filter(l => l !== fn));
    },
  } as unknown as HTMLElement;
  const fire = (type: string, event: object) => {
    for (const fn of listeners.get(type) ?? []) fn({ preventDefault() {}, ...event });
  };
  const count = () => [...listeners.values()].reduce((n, l) => n + l.length, 0);
  return { handle, attrs, fire, count };
}

function setup(start: number) {
  const h = fakeHandle();
  let value = start;
  let resets = 0;
  const dispose = setupSplitter({
    handle: h.handle,
    get: () => value,
    set: v => { value = v; },
    step: 16, min: 180, max: 420,
    fromPointer: e => e.clientX,
    onReset: () => { resets += 1; },
  });
  return { ...h, value: () => value, resets: () => resets, dispose };
}

describe('setupSplitter', () => {
  it('arrow keys add and subtract the step', () => {
    const s = setup(248);
    s.fire('keydown', { key: 'ArrowRight' });
    expect(s.value()).toBe(264);
    s.fire('keydown', { key: 'ArrowLeft' });
    s.fire('keydown', { key: 'ArrowLeft' });
    expect(s.value()).toBe(232);
  });

  it('Home sets min and End sets max', () => {
    const s = setup(248);
    s.fire('keydown', { key: 'Home' });
    expect(s.value()).toBe(180);
    s.fire('keydown', { key: 'End' });
    expect(s.value()).toBe(420);
  });

  it('clamps every change to min and max', () => {
    const s = setup(412);
    s.fire('keydown', { key: 'ArrowRight' });
    expect(s.value()).toBe(420);
    const low = setup(186);
    low.fire('keydown', { key: 'ArrowLeft' });
    expect(low.value()).toBe(180);
  });

  it('aria-valuenow follows the value', () => {
    const s = setup(248);
    expect(s.attrs.get('aria-valuenow')).toBe('248');
    expect(s.attrs.get('aria-valuemin')).toBe('180');
    expect(s.attrs.get('aria-valuemax')).toBe('420');
    s.fire('keydown', { key: 'ArrowRight' });
    expect(s.attrs.get('aria-valuenow')).toBe('264');
  });

  it('a double-click calls onReset', () => {
    const s = setup(300);
    s.fire('dblclick', {});
    expect(s.resets()).toBe(1);
  });

  it('dragging sets the value from the pointer, clamped', () => {
    const s = setup(248);
    s.fire('pointerdown', { pointerId: 1, clientX: 248 });
    s.fire('pointermove', { pointerId: 1, clientX: 300 });
    expect(s.value()).toBe(300);
    s.fire('pointermove', { pointerId: 1, clientX: 999 });
    expect(s.value()).toBe(420);
    s.fire('pointerup', { pointerId: 1 });
    s.fire('pointermove', { pointerId: 1, clientX: 200 });
    expect(s.value()).toBe(420);
  });

  it('ignores other keys and removes its listeners on dispose', () => {
    const s = setup(248);
    s.fire('keydown', { key: 'a' });
    expect(s.value()).toBe(248);
    s.dispose();
    expect(s.count()).toBe(0);
  });
});
