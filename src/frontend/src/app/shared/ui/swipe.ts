import { Directive, output } from '@angular/core';
import { haptic } from '../platform';

export type SwipeDirection = 'previous' | 'next';

const MIN_DISTANCE_PX = 56;
const MAX_DURATION_MS = 700;

/**
 * A horizontal swipe with a finger: right-to-left is `next`, left-to-right `previous`. Vertical
 * scrolling still belongs to the page (`touch-action: pan-y`); mouse and pen are ignored, so
 * buttons remain the way to do the same thing everywhere else.
 */
@Directive({
  selector: '[appSwipe]',
  host: {
    style: 'touch-action: pan-y',
    '(pointerdown)': 'start($event)',
    '(pointerup)': 'end($event)',
    '(pointercancel)': 'cancel()',
  },
})
export class Swipe {
  readonly appSwipe = output<SwipeDirection>();

  private origin: { id: number; x: number; y: number; at: number } | null = null;

  protected start(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || !event.isPrimary) {
      return;
    }
    this.origin = { id: event.pointerId, x: event.clientX, y: event.clientY, at: Date.now() };
  }

  protected end(event: PointerEvent): void {
    const origin = this.origin;
    this.origin = null;
    if (!origin || origin.id !== event.pointerId) {
      return;
    }
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (
      Math.abs(dx) >= MIN_DISTANCE_PX &&
      Math.abs(dx) > 2 * Math.abs(dy) &&
      Date.now() - origin.at <= MAX_DURATION_MS
    ) {
      haptic.tick();
      this.appSwipe.emit(dx < 0 ? 'next' : 'previous');
    }
  }

  protected cancel(): void {
    this.origin = null;
  }
}
