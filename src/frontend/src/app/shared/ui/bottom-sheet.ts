import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { haptic, prefersReducedMotion } from '../platform';

/** Dragged this far down (or flicked), the sheet closes. */
const DISMISS_PX = 96;
const FLICK_PX = 40;
const FLICK_VELOCITY = 0.5;
const ENTER_MS = 320;
const EXIT_MS = 220;
const EASE_SHEET = 'cubic-bezier(0.32, 0.72, 0, 1)';
/** The scrim's darkening, applied to the status bar colour too (`theme-color`). */
const SCRIM_ALPHA = 0.4;

interface CloseWatcherLike {
  onclose: ((event: Event) => void) | null;
  destroy(): void;
}
type CloseWatcherCtor = new () => CloseWatcherLike;

let openSheets = 0;
let savedOverflow = '';

/** `#rrggbb` darkened toward black by the scrim's alpha; anything else is returned as is. */
export function dimmed(hex: string, alpha = SCRIM_ALPHA): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) {
    return hex;
  }
  const n = parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((n >> shift) & 255) * (1 - alpha));
  return `#${[channel(16), channel(8), channel(0)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A bottom sheet for a phone: slides up over a scrim, closes by dragging it down, tapping the
 * scrim, Esc, or Android's Back (CloseWatcher, without touching history). While open, the page
 * behind doesn't scroll, the status bar dims with the scrim, and focus stays inside; it goes back
 * where it was on close. On wide screens it is a centred panel. Under reduced motion it fades.
 * The content is projected; `closed` fires once the exit animation has finished.
 */
@Component({
  selector: 'app-bottom-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'requestClose()',
    '(keydown.tab)': 'trapFocus($event)',
    '(keydown.shift.tab)': 'trapFocus($event)',
  },
  template: `
    <button
      #backdrop
      type="button"
      class="sheet__backdrop"
      tabindex="-1"
      [attr.aria-label]="closeLabel()"
      (click)="requestClose()"
    ></button>
    <section
      #panel
      class="sheet"
      role="dialog"
      aria-modal="true"
      [attr.aria-labelledby]="labelledBy()"
    >
      <div class="sheet__handle" aria-hidden="true"></div>
      <ng-content />
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: grid;
      align-items: end;
      justify-items: center;
    }
    .sheet__backdrop {
      position: absolute;
      inset: 0;
      border: 0;
      background: var(--color-scrim);
      cursor: pointer;
    }
    .sheet {
      position: relative;
      display: grid;
      gap: var(--space-4);
      width: min(100%, 640px);
      max-height: 92dvh;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--space-3) var(--gutter) calc(var(--space-6) + env(safe-area-inset-bottom));
      border-radius: var(--radius-card) var(--radius-card) 0 0;
      background: var(--color-surface);
      box-shadow: var(--shadow-overlay);
      touch-action: pan-y;
    }
    .sheet__handle {
      justify-self: center;
      width: 40px;
      height: 4px;
      border-radius: var(--radius-pill);
      background: var(--color-border);
    }
    @media (min-width: 1024px) {
      :host {
        align-items: center;
      }
      .sheet {
        padding: var(--space-6) var(--space-8);
        border-radius: var(--radius-card);
      }
      .sheet__handle {
        display: none;
      }
    }
  `,
})
export class BottomSheet {
  private readonly document = inject(DOCUMENT);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly backdrop = viewChild.required<ElementRef<HTMLElement>>('backdrop');

  /** The id of the sheet's heading. */
  readonly labelledBy = input.required<string>();
  /** Spoken label of the scrim (it closes the sheet). */
  readonly closeLabel = input.required<string>();
  readonly closed = output<void>();

  private readonly returnFocus = this.document.activeElement as HTMLElement | null;
  private watcher: CloseWatcherLike | null = null;
  private closing = false;
  private drag: { id: number; startY: number; lastY: number; lastAt: number; y: number } | null =
    null;

  constructor() {
    this.open();
    let stopDrag: (() => void) | null = null;
    afterNextRender(() => {
      this.animateIn();
      stopDrag = this.listenForDrag(this.panel().nativeElement);
    });
    inject(DestroyRef).onDestroy(() => {
      stopDrag?.();
      this.release();
    });
  }

  /** Closes with the exit animation (Esc, Back, scrim, a close button). */
  requestClose(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    const finish = () => this.closed.emit();
    const panel = this.panel().nativeElement;
    if (prefersReducedMotion() || typeof panel.animate !== 'function') {
      finish();
      return;
    }
    const from = this.drag?.y ?? this.currentOffset();
    this.drag = null;
    panel.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(100%)' }], {
      duration: EXIT_MS,
      easing: 'ease-in',
      fill: 'forwards',
    });
    this.backdrop()
      .nativeElement.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: EXIT_MS,
        fill: 'forwards',
      })
      .finished.then(finish, finish);
  }

  /**
   * Touch events rather than pointer events: the sheet's content scrolls vertically, and the
   * browser cancels pointer events as soon as it takes a vertical pan. A pull down from the top of
   * the content (or on the handle) moves the sheet; anything else scrolls.
   */
  private listenForDrag(panel: HTMLElement): () => void {
    const start = (e: TouchEvent) => {
      const touch = e.touches[0];
      const target = e.target as Element | null;
      if (
        e.touches.length !== 1 ||
        panel.scrollTop > 0 ||
        target?.closest('input, select, textarea') !== null
      ) {
        this.drag = null;
        return;
      }
      this.drag = {
        id: touch.identifier,
        startY: touch.clientY,
        lastY: touch.clientY,
        lastAt: e.timeStamp,
        y: 0,
      };
    };
    const move = (e: TouchEvent) => {
      const drag = this.drag;
      const touch = [...e.touches].find((t) => t.identifier === drag?.id);
      if (!drag || !touch) {
        return;
      }
      const dy = touch.clientY - drag.startY;
      if (dy <= 0 || panel.scrollTop > 0) {
        if (drag.y > 0) {
          panel.style.transform = '';
          drag.y = 0;
        }
        return;
      }
      e.preventDefault();
      drag.y = dy;
      drag.lastY = touch.clientY;
      drag.lastAt = e.timeStamp;
      panel.style.transform = `translateY(${dy}px)`;
      this.backdrop().nativeElement.style.opacity = String(Math.max(0, 1 - dy / 400));
    };
    const end = (e: TouchEvent) => {
      const drag = this.drag;
      const touch = [...e.changedTouches].find((t) => t.identifier === drag?.id);
      if (!drag || !touch || drag.y === 0) {
        this.drag = null;
        return;
      }
      const velocity = (touch.clientY - drag.lastY) / Math.max(e.timeStamp - drag.lastAt, 1);
      if (drag.y > DISMISS_PX || (drag.y > FLICK_PX && velocity > FLICK_VELOCITY)) {
        haptic.snap();
        this.requestClose();
        return;
      }
      this.dragCancel();
    };
    const cancel = () => this.dragCancel();
    panel.addEventListener('touchstart', start, { passive: true });
    panel.addEventListener('touchmove', move, { passive: false });
    panel.addEventListener('touchend', end, { passive: true });
    panel.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      panel.removeEventListener('touchstart', start);
      panel.removeEventListener('touchmove', move);
      panel.removeEventListener('touchend', end);
      panel.removeEventListener('touchcancel', cancel);
    };
  }

  private dragCancel(): void {
    const panel = this.panel().nativeElement;
    const from = this.drag?.y ?? 0;
    this.drag = null;
    panel.style.transform = '';
    this.backdrop().nativeElement.style.opacity = '';
    if (from > 0 && typeof panel.animate === 'function' && !prefersReducedMotion()) {
      panel.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], {
        duration: 200,
        easing: EASE_SHEET,
      });
    }
  }

  /** Keeps Tab inside the sheet. */
  protected trapFocus(event: Event): void {
    const keyboard = event as KeyboardEvent;
    const focusable = [
      ...this.panel().nativeElement.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea, summary, [tabindex]:not([tabindex="-1"])',
      ),
    ];
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.document.activeElement;
    if (keyboard.shiftKey && (active === first || !this.panel().nativeElement.contains(active))) {
      keyboard.preventDefault();
      last.focus();
    } else if (!keyboard.shiftKey && active === last) {
      keyboard.preventDefault();
      first.focus();
    }
  }

  private currentOffset(): number {
    const transform = this.panel().nativeElement.style.transform;
    const match = /translateY\(([-\d.]+)px\)/.exec(transform);
    return match ? Number(match[1]) : 0;
  }

  private animateIn(): void {
    const panel = this.panel().nativeElement;
    if (prefersReducedMotion() || typeof panel.animate !== 'function') {
      return;
    }
    panel.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], {
      duration: ENTER_MS,
      easing: EASE_SHEET,
    });
    this.backdrop().nativeElement.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: ENTER_MS,
    });
  }

  private open(): void {
    const root = this.document.documentElement;
    if (openSheets === 0) {
      savedOverflow = root.style.overflow;
      root.style.overflow = 'hidden';
      this.dimStatusBar(true);
    }
    openSheets++;
    const Ctor = (
      this.document.defaultView as (Window & { CloseWatcher?: CloseWatcherCtor }) | null
    )?.CloseWatcher;
    if (typeof Ctor === 'function') {
      try {
        this.watcher = new Ctor();
        this.watcher.onclose = () => {
          this.watcher = null;
          this.requestClose();
        };
      } catch {
        this.watcher = null;
      }
    }
  }

  private release(): void {
    this.watcher?.destroy();
    this.watcher = null;
    openSheets = Math.max(0, openSheets - 1);
    if (openSheets === 0) {
      this.document.documentElement.style.overflow = savedOverflow;
      this.dimStatusBar(false);
    }
    if (this.returnFocus?.isConnected) {
      this.returnFocus.focus({ preventScroll: true });
    }
  }

  private dimStatusBar(on: boolean): void {
    for (const meta of this.document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    )) {
      const base = meta.dataset['base'] ?? meta.content;
      meta.dataset['base'] = base;
      meta.content = on ? dimmed(base) : base;
    }
  }
}
