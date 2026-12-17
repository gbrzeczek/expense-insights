import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';

export interface SnackbarMessage {
  text: string;
  /** An optional action, e.g. "Zastosuj do wszystkich". */
  actionLabel?: string;
  action?: () => void;
  /** Stays until acted on or replaced, e.g. "a new version is ready". */
  persistent?: boolean;
}

/** One message at a time at the bottom of the screen; it hides itself after a while. */
@Injectable({ providedIn: 'root' })
export class Snackbar {
  static readonly durationMs = 8000;

  private readonly state = signal<SnackbarMessage | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly message = this.state.asReadonly();

  show(message: SnackbarMessage): void {
    clearTimeout(this.timer);
    this.state.set(message);
    if (!message.persistent) {
      this.timer = setTimeout(() => this.dismiss(), Snackbar.durationMs);
    }
  }

  /** While a finger is on the message it stays; letting go gives it a full duration again. */
  hold(): void {
    clearTimeout(this.timer);
  }

  release(): void {
    const message = this.state();
    if (message && !message.persistent) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.dismiss(), Snackbar.durationMs);
    }
  }

  dismiss(): void {
    clearTimeout(this.timer);
    this.state.set(null);
  }

  /** Runs the message's action and hides it. */
  act(): void {
    const action = this.state()?.action;
    this.dismiss();
    action?.();
  }
}

/**
 * Renders the {@link Snackbar} message. Place once, in the shell. It slides in; touching it keeps
 * it up, and swiping it sideways dismisses it.
 */
@Component({
  selector: 'app-snackbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="snackbar__region" role="status" aria-live="polite">
      @if (snackbar.message(); as m) {
        <div
          class="snackbar"
          [style.transform]="dragX() ? 'translateX(' + dragX() + 'px)' : null"
          [style.opacity]="dragX() ? 1 - Math.min(Math.abs(dragX()) / 200, 0.8) : null"
          (pointerdown)="down($event)"
          (pointermove)="move($event)"
          (pointerup)="up()"
          (pointercancel)="up()"
        >
          <p class="snackbar__text">{{ m.text }}</p>
          @if (m.actionLabel) {
            <button type="button" class="snackbar__action" (click)="snackbar.act()">
              {{ m.actionLabel }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .snackbar__region {
      position: fixed;
      inset: auto var(--gutter)
        calc(var(--nav-height) + var(--space-3) + env(safe-area-inset-bottom));
      z-index: 30;
      display: grid;
      justify-items: center;
      pointer-events: none;
    }
    .snackbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-4);
      width: min(100%, 560px);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-card);
      background: var(--color-ink);
      color: var(--color-bg);
      box-shadow: var(--shadow-overlay);
      pointer-events: auto;
      touch-action: pan-y;
      animation: snackbar-in var(--duration-base) var(--ease);
    }
    @keyframes snackbar-in {
      from {
        opacity: 0;
        transform: translateY(16px);
      }
    }
    .snackbar__text {
      flex: 1 1 12rem;
      font-size: var(--text-support);
    }
    .snackbar__action {
      min-height: var(--touch-target);
      padding: 0 var(--space-3);
      border: 1px solid var(--color-bg);
      border-radius: var(--radius-button);
      background: transparent;
      color: var(--color-bg);
      font: inherit;
      font-size: var(--text-support);
      font-weight: var(--weight-medium);
      cursor: pointer;
    }
    @media (min-width: 1024px) {
      .snackbar__region {
        inset-block-end: var(--space-6);
      }
    }
  `,
})
export class SnackbarHost {
  protected readonly snackbar = inject(Snackbar);
  protected readonly Math = Math;
  /** Swiping the message sideways dismisses it. */
  protected readonly dragX = signal(0);
  private startX: number | null = null;

  protected down(event: PointerEvent): void {
    this.snackbar.hold();
    this.startX = event.pointerType === 'mouse' ? null : event.clientX;
  }

  protected move(event: PointerEvent): void {
    if (this.startX !== null) {
      this.dragX.set(event.clientX - this.startX);
    }
  }

  protected up(): void {
    const dx = this.dragX();
    this.startX = null;
    this.dragX.set(0);
    if (Math.abs(dx) > 80) {
      this.snackbar.dismiss();
    } else {
      this.snackbar.release();
    }
  }
}
