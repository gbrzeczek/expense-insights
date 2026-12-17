import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { haptic, isIOS, isStandalone, prefersReducedMotion } from '../../shared/platform';

/** A screen that can go back (its top bar registers it). */
export interface BackTarget {
  canGoBack(): boolean;
  goBack(): void;
}

const EDGE_PX = 24;
const DECIDE_PX = 8;
const COMMIT_RATIO = 0.35;
const FLICK_VELOCITY = 0.5;
const SETTLE_MS = 200;

/** Set while a swipe-back navigation runs, so it doesn't also get a view transition. */
let skipTransition = false;

/** True once for the navigation that a swipe-back started. */
export function takeSkipTransition(): boolean {
  const skip = skipTransition;
  skipTransition = false;
  return skip;
}

/**
 * The iOS back swipe for the installed app. In Safari the browser has its own, and Android has the
 * system back gesture, so it is only on in an installed iOS app, which has neither. A drag from
 * the left edge moves the screen with the finger; past a third of the width (or with a flick) it
 * goes back like the top bar's chevron, otherwise it settles back.
 */
@Injectable({ providedIn: 'root' })
export class SwipeBack {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly targets: BackTarget[] = [];

  /** For tests and the style guide: turn it on outside an installed iOS app. */
  static force = false;

  register(target: BackTarget): () => void {
    this.targets.push(target);
    return () => {
      const index = this.targets.indexOf(target);
      if (index >= 0) {
        this.targets.splice(index, 1);
      }
    };
  }

  install(): void {
    const view = this.document.defaultView;
    if (!view || !(SwipeBack.force || (isIOS() && isStandalone()))) {
      return;
    }
    let drag: {
      id: number;
      x: number;
      y: number;
      dx: number;
      at: number;
      lastX: number;
      lastAt: number;
      decided: boolean;
      screen: HTMLElement;
    } | null = null;

    const screen = () => this.document.querySelector<HTMLElement>('main.content');
    const current = () => this.targets[this.targets.length - 1];
    const sheetOpen = () => this.document.documentElement.style.overflow === 'hidden';

    const settle = (el: HTMLElement, to: number, then?: () => void) => {
      el.style.transition = prefersReducedMotion()
        ? 'none'
        : `transform ${SETTLE_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
      el.style.transform = `translateX(${to}px)`;
      setTimeout(
        () => {
          el.style.transition = '';
          then?.();
        },
        prefersReducedMotion() ? 0 : SETTLE_MS,
      );
    };

    view.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        const touch = e.touches[0];
        const el = screen();
        if (
          e.touches.length !== 1 ||
          touch.clientX > EDGE_PX ||
          !el ||
          sheetOpen() ||
          !current()?.canGoBack()
        ) {
          drag = null;
          return;
        }
        drag = {
          id: touch.identifier,
          x: touch.clientX,
          y: touch.clientY,
          dx: 0,
          at: e.timeStamp,
          lastX: touch.clientX,
          lastAt: e.timeStamp,
          decided: false,
          screen: el,
        };
      },
      { passive: true },
    );

    view.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        const touch = [...e.touches].find((t) => t.identifier === drag?.id);
        if (!drag || !touch) {
          return;
        }
        const dx = touch.clientX - drag.x;
        const dy = touch.clientY - drag.y;
        if (!drag.decided) {
          if (Math.abs(dy) > DECIDE_PX && Math.abs(dy) > Math.abs(dx)) {
            drag = null;
            return;
          }
          if (dx < DECIDE_PX) {
            return;
          }
          drag.decided = true;
          drag.screen.style.boxShadow = 'var(--shadow-overlay)';
        }
        e.preventDefault();
        drag.dx = Math.max(0, dx);
        drag.lastX = touch.clientX;
        drag.lastAt = e.timeStamp;
        drag.screen.style.transform = `translateX(${drag.dx}px)`;
      },
      { passive: false },
    );

    const end = (e: TouchEvent, cancelled: boolean) => {
      const d = drag;
      drag = null;
      if (!d?.decided) {
        return;
      }
      const touch = [...e.changedTouches].find((t) => t.identifier === d.id);
      const velocity = touch ? (touch.clientX - d.lastX) / Math.max(e.timeStamp - d.lastAt, 1) : 0;
      const width = view.innerWidth;
      const reset = () => {
        d.screen.style.transform = '';
        d.screen.style.boxShadow = '';
      };
      if (!cancelled && (d.dx > width * COMMIT_RATIO || velocity > FLICK_VELOCITY)) {
        haptic.snap();
        settle(d.screen, width, () => {
          skipTransition = true;
          const sub = this.router.events
            .pipe(filter((ev) => ev instanceof NavigationEnd))
            .subscribe(() => {
              sub.unsubscribe();
              reset();
              if (!prefersReducedMotion() && typeof d.screen.animate === 'function') {
                d.screen.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
              }
            });
          current()?.goBack();
          // If nothing navigates (no history), put the screen back.
          setTimeout(() => {
            if (d.screen.style.transform) {
              sub.unsubscribe();
              reset();
            }
          }, 1000);
        });
      } else {
        settle(d.screen, 0, reset);
      }
    };
    view.addEventListener('touchend', (e) => end(e, false), { passive: true });
    view.addEventListener('touchcancel', (e) => end(e, true), { passive: true });
  }
}
