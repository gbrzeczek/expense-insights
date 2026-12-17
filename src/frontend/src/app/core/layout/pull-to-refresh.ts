import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { haptic, prefersReducedMotion } from '../../shared/platform';
import { Connectivity } from '../pwa/connectivity';

/** Pulled this far (after resistance), letting go reloads. */
const THRESHOLD_PX = 64;
/** Where the screen rests while it reloads. */
const HOLD_PX = 52;
const MAX_PX = 120;
/** The spinner shows at least this long, so a fast reload still reads as one. */
const MIN_SPIN_MS = 450;
const MAX_SPIN_MS = 10_000;

type Phase = 'idle' | 'pulling' | 'armed' | 'refreshing';

/** Resistance: the screen follows the finger less and less. */
function resist(dy: number): number {
  return Math.min(MAX_PX, Math.pow(dy, 0.85));
}

/**
 * Pull to refresh, as in a native list: at the top of the page, pulling down moves the screen with
 * resistance and turns an arrow; past the threshold (a tick) letting go reloads what is on screen
 * and holds a spinner until the loads finish. Touch only; the browser's own pull-to-refresh is off
 * (`overscroll-behavior-y` in `_base.scss`), and an installed app has none.
 */
@Component({
  selector: 'app-pull-to-refresh',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ptr"
      *transloco="let t"
      [class.ptr--visible]="phase() !== 'idle'"
      [class.ptr--armed]="phase() === 'armed'"
      [class.ptr--spinning]="phase() === 'refreshing'"
      [style.transform]="'translate(-50%, ' + (offset() - 44) + 'px)'"
      [style.--turn]="offset() / thresholdPx"
      role="status"
      [attr.aria-label]="phase() === 'refreshing' ? t('pwa.refreshing') : null"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        @if (phase() === 'refreshing') {
          <circle cx="12" cy="12" r="8" />
        } @else {
          <path d="M11 4h2v12l4.5-4.5 1.4 1.4L12 19.8l-6.9-6.9 1.4-1.4L11 16z" />
        }
      </svg>
    </div>
  `,
  styles: `
    .ptr {
      position: fixed;
      top: env(safe-area-inset-top);
      left: 50%;
      z-index: 6;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: var(--radius-pill);
      background: var(--color-surface);
      border: var(--border);
      box-shadow: var(--shadow-overlay);
      color: var(--color-ink-muted);
      opacity: 0;
      pointer-events: none;

      svg {
        width: 20px;
        height: 20px;
        fill: currentColor;
        transform: rotate(calc(var(--turn, 0) * 180deg));
        transition: transform var(--duration-fast) var(--ease);
      }
      circle {
        fill: none;
        stroke: currentColor;
        stroke-width: 2.5;
        stroke-dasharray: 36 50;
        stroke-linecap: round;
      }
    }
    .ptr--visible {
      opacity: 1;
    }
    .ptr--armed {
      color: var(--color-accent-text);
    }
    .ptr--spinning svg {
      animation: ptr-spin 0.8s linear infinite;
    }
    @keyframes ptr-spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ptr--spinning svg {
        animation: none;
      }
    }
  `,
})
export class PullToRefresh {
  private readonly document = inject(DOCUMENT);
  private readonly connectivity = inject(Connectivity);

  protected readonly thresholdPx = THRESHOLD_PX;
  protected readonly phase = signal<Phase>('idle');
  protected readonly offset = signal(0);

  private refreshStarted = 0;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const view = this.document.defaultView;
    if (!view) {
      return;
    }
    let start: { id: number; y: number; x: number; decided: boolean } | null = null;
    const screen = () => this.document.querySelector<HTMLElement>('main.content');

    const onStart = (e: TouchEvent) => {
      if (
        e.touches.length !== 1 ||
        view.scrollY > 0 ||
        this.phase() === 'refreshing' ||
        this.document.documentElement.style.overflow === 'hidden'
      ) {
        start = null;
        return;
      }
      const t = e.touches[0];
      start = { id: t.identifier, x: t.clientX, y: t.clientY, decided: false };
    };
    const onMove = (e: TouchEvent) => {
      const t = [...e.touches].find((touch) => touch.identifier === start?.id);
      if (!start || !t) {
        return;
      }
      const dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (!start.decided) {
        // Sideways (the month chart, a back swipe) or upwards: not ours.
        if (Math.abs(dx) > Math.abs(dy) || dy < 0 || view.scrollY > 0) {
          if (Math.abs(dx) > 6 || dy < -6) {
            start = null;
          }
          return;
        }
        if (dy < 6) {
          return;
        }
        start.decided = true;
      }
      e.preventDefault();
      const offset = resist(Math.max(0, dy));
      const armed = offset >= THRESHOLD_PX;
      if (armed && this.phase() !== 'armed') {
        haptic.snap();
      }
      this.phase.set(armed ? 'armed' : 'pulling');
      this.move(screen(), offset, false);
    };
    const onEnd = () => {
      const was = start;
      start = null;
      if (!was?.decided) {
        return;
      }
      if (this.phase() === 'armed') {
        this.phase.set('refreshing');
        this.refreshStarted = Date.now();
        this.move(screen(), HOLD_PX, true);
        this.connectivity.refresh();
        // If nothing started loading, finish after the minimum spin.
        this.settleTimer = setTimeout(() => this.finish(), MAX_SPIN_MS);
        setTimeout(() => this.maybeFinish(), MIN_SPIN_MS);
      } else {
        this.phase.set('idle');
        this.move(screen(), 0, true);
      }
    };

    view.addEventListener('touchstart', onStart, { passive: true });
    view.addEventListener('touchmove', onMove, { passive: false });
    view.addEventListener('touchend', onEnd, { passive: true });
    view.addEventListener('touchcancel', onEnd, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.settleTimer);
      view.removeEventListener('touchstart', onStart);
      view.removeEventListener('touchmove', onMove);
      view.removeEventListener('touchend', onEnd);
      view.removeEventListener('touchcancel', onEnd);
    });

    // Done when every load the refresh started has finished.
    effect(() => {
      if (this.connectivity.pending() === 0) {
        this.maybeFinish();
      }
    });
  }

  private maybeFinish(): void {
    if (
      this.phase() === 'refreshing' &&
      this.connectivity.pending() === 0 &&
      Date.now() - this.refreshStarted >= MIN_SPIN_MS
    ) {
      this.finish();
    }
  }

  private finish(): void {
    clearTimeout(this.settleTimer);
    if (this.phase() !== 'refreshing') {
      return;
    }
    this.phase.set('idle');
    this.move(this.document.querySelector<HTMLElement>('main.content'), 0, true);
  }

  private move(el: HTMLElement | null, offset: number, animate: boolean): void {
    this.offset.set(offset);
    if (!el) {
      return;
    }
    el.style.transition =
      animate && !prefersReducedMotion() ? 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1)' : '';
    el.style.transform = offset > 0 ? `translateY(${offset}px)` : '';
  }
}
