// A touch highlight like a native list's. `:active` lights a row the moment a finger lands, so
// every scroll flashes whatever it started on. This marks the pressed control with `data-pressed`
// after a short delay, drops it as soon as the finger moves or the page scrolls, and flashes it
// briefly for quick taps. Styles use `[data-pressed]` (`_base.scss`), never `:active`. Ported from
// splittr (`frontend/src/lib/press.ts`).

const DELAY_MS = 70;
const TAP_FLASH_MS = 110;
const MOVE_CANCEL_PX = 10;
const PRESSABLE =
  'button, a[href], [role="button"], [role="radio"], [role="tab"], label, summary, [data-pressable]';

interface Press {
  el: Element;
  id: number;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout> | null;
  shown: boolean;
}

let current: Press | null = null;
let installed = false;

function show(p: Press): void {
  p.timer = null;
  p.shown = true;
  p.el.setAttribute('data-pressed', '');
}

function clear(flash = false): void {
  const p = current;
  current = null;
  if (!p) {
    return;
  }
  if (p.timer !== null) {
    clearTimeout(p.timer);
  }
  if (flash && !p.shown) {
    p.el.setAttribute('data-pressed', '');
    setTimeout(() => p.el.removeAttribute('data-pressed'), TAP_FLASH_MS);
    return;
  }
  p.el.removeAttribute('data-pressed');
}

function onDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse' || !e.isPrimary) {
    return;
  }
  clear();
  const el = e.target instanceof Element ? e.target.closest(PRESSABLE) : null;
  if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
    return;
  }
  current = { el, id: e.pointerId, x: e.clientX, y: e.clientY, timer: null, shown: false };
  const p = current;
  p.timer = setTimeout(() => show(p), DELAY_MS);
}

function onMove(e: PointerEvent): void {
  const p = current;
  if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) {
    clear();
  }
}

function onUp(e: PointerEvent): void {
  if (current?.id === e.pointerId) {
    clear(true);
  }
}

function onCancel(e: PointerEvent): void {
  if (current?.id === e.pointerId) {
    clear();
  }
}

/** Installs the press feedback once for the whole document. */
export function installPressFeedback(): void {
  if (installed || typeof window === 'undefined') {
    return;
  }
  installed = true;
  const options = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', onDown, options);
  window.addEventListener('pointermove', onMove, options);
  window.addEventListener('pointerup', onUp, options);
  window.addEventListener('pointercancel', onCancel, options);
  window.addEventListener('scroll', () => clear(), options);
}
