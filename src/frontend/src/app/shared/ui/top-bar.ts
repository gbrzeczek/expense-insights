import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { SwipeBack } from '../../core/layout/swipe-back';
import { haptic } from '../platform';

/** Scrolled this far, the compact title appears in the bar (the large title has gone under it). */
const COLLAPSE_AT_PX = 56;

/**
 * The bar at the top of a screen, like a native navigation bar: on sub-screens a back chevron
 * with the parent's name; once the page's large title scrolls away, a compact title fades in and
 * the bar gets a hairline. Back returns through history when the user came from inside the app,
 * and to `back` otherwise (a deep link, a shortcut, a shared file), so it never leaves the app.
 */
@Component({
  selector: 'app-top-bar',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.scrolled]': 'scrolled()' },
  template: `
    <div class="bar" *transloco="let t">
      @if (back()) {
        <button
          type="button"
          class="bar__back"
          [attr.aria-label]="t('nav.backTo', { to: backLabel() })"
          (click)="goBack()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z" />
          </svg>
          <span class="bar__back-label">{{ backLabel() }}</span>
        </button>
      }
      <span class="bar__title" aria-hidden="true">{{ title() }}</span>
      <span class="bar__end"><ng-content /></span>
    </div>
  `,
  styles: `
    :host {
      position: sticky;
      top: 0;
      z-index: 5;
      display: block;
      // Full bleed over the content's top padding and gutters.
      // The large title follows closely, as under a native navigation bar.
      margin: calc(-1 * var(--space-6)) calc(-1 * var(--gutter))
        calc(var(--space-2) - var(--page-gap, var(--section-gap)));
      padding: env(safe-area-inset-top) var(--gutter) 0;
      background: var(--color-bg);
      border-bottom: 1px solid transparent;
      transition: border-color var(--duration-base) var(--ease);
      user-select: none;
      -webkit-user-select: none;
    }
    :host(.scrolled) {
      border-bottom-color: var(--color-border);
    }
    .bar {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: var(--topbar-height);
    }
    .bar__back {
      display: inline-flex;
      align-items: center;
      justify-self: start;
      min-width: var(--touch-target);
      min-height: var(--touch-target);
      // Room for the centred title once it shows; the label shortens before the title does.
      max-width: 42%;
      margin-left: calc(-1 * var(--space-3));
      padding: 0 var(--space-2) 0 var(--space-1);
      border: 0;
      border-radius: var(--radius-control);
      background: none;
      color: var(--color-accent-text);
      font: inherit;
      font-size: var(--text-body);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;

      svg {
        flex: none;
        width: 28px;
        height: 28px;
        fill: currentColor;
      }
    }
    .bar__back-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    // Centred on the screen whatever the sides hold, and out of the layout while hidden.
    .bar__title {
      position: absolute;
      left: 50%;
      max-width: 36%;
      translate: -50% 0;
      overflow: hidden;
      font-weight: var(--weight-medium);
      text-overflow: ellipsis;
      white-space: nowrap;
      opacity: 0;
      transform: translateY(4px);
      transition:
        opacity var(--duration-base) var(--ease),
        transform var(--duration-base) var(--ease);
    }
    :host(.scrolled) .bar__title {
      opacity: 1;
      transform: none;
    }
    .bar__end {
      margin-left: auto;
    }
    @media (min-width: 1024px) {
      :host {
        margin-top: calc(-1 * var(--space-12));
      }
    }
  `,
})
export class TopBar {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  /** The compact title shown once the page has scrolled. */
  readonly title = input('');
  /** Where Back goes when there is no in-app history (omit on top-level screens). */
  readonly back = input<string | null>(null);
  /** The parent screen's name next to the chevron. */
  readonly backLabel = input('');

  protected readonly scrolled = signal(false);

  constructor() {
    const onScroll = () => this.scrolled.set(window.scrollY > COLLAPSE_AT_PX);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const unregister = inject(SwipeBack).register({
      canGoBack: () => this.back() !== null,
      goBack: () => this.goBack(true),
    });
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('scroll', onScroll);
      unregister();
    });
  }

  /** Back through history if the user came from inside the app, else up to the parent. */
  goBack(fromGesture = false): void {
    const fallback = this.back();
    if (!fallback) {
      return;
    }
    if (!fromGesture) {
      haptic.tick();
    }
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
    } else {
      void this.router.navigateByUrl(fallback, { replaceUrl: true });
    }
  }
}
