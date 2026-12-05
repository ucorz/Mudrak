// A keyboard- and pointer-driven separator, adapted from gati-chitra's single splitter so the same
// code drives both the explorer width (px) and the editor/preview split (a fraction).
export function setupSplitter(env: {
  handle: HTMLElement; get(): number; set(v: number): void;
  step: number; min: number; max: number;
  fromPointer(e: PointerEvent): number;   // value for a pointer position
  onReset(): void;                        // double-click
}): () => void {
  const { handle, step, min, max } = env;
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  // Two decimals keep fractional values readable for assistive technology.
  const show = (v: number) => handle.setAttribute('aria-valuenow', String(Math.round(v * 100) / 100));

  handle.setAttribute('aria-valuemin', String(min));
  handle.setAttribute('aria-valuemax', String(max));
  show(env.get());

  const apply = (v: number) => {
    const next = clamp(v);
    env.set(next);
    show(next);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const next =
      e.key === 'ArrowRight' ? env.get() + step :
      e.key === 'ArrowLeft' ? env.get() - step :
      e.key === 'Home' ? min :
      e.key === 'End' ? max : null;
    if (next === null) return;
    e.preventDefault();
    apply(next);
  };

  let dragging: number | null = null;
  const onPointerDown = (e: PointerEvent) => {
    e.preventDefault();
    dragging = e.pointerId;
    // Capture keeps the drag going when the pointer leaves the thin handle.
    handle.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (dragging === e.pointerId) apply(env.fromPointer(e));
  };
  const onPointerEnd = (e: PointerEvent) => {
    if (dragging !== e.pointerId) return;
    dragging = null;
    if (handle.hasPointerCapture?.(e.pointerId)) handle.releasePointerCapture(e.pointerId);
  };
  const onDoubleClick = () => {
    env.onReset();
    show(env.get());
  };

  const listeners: [string, EventListener][] = [
    ['keydown', onKeyDown as EventListener],
    ['pointerdown', onPointerDown as EventListener],
    ['pointermove', onPointerMove as EventListener],
    ['pointerup', onPointerEnd as EventListener],
    ['pointercancel', onPointerEnd as EventListener],
    ['dblclick', onDoubleClick],
  ];
  for (const [type, fn] of listeners) handle.addEventListener(type, fn);
  return () => {
    for (const [type, fn] of listeners) handle.removeEventListener(type, fn);
  };
}
