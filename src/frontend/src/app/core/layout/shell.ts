import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { SnackbarHost } from '../../shared/ui/snackbar';
import { haptic, prefersReducedMotion } from '../../shared/platform';
import { Connectivity } from '../pwa/connectivity';
import { PullToRefresh } from './pull-to-refresh';
import { NAV_ITEMS } from './nav-items';

/**
 * The signed-in layout: bottom navigation on phones, a side navigation on desktop, and a quiet
 * note while the app shows cached data because the server can't be reached.
 */
@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TranslocoDirective,
    SnackbarHost,
    PullToRefresh,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  protected readonly navItems = NAV_ITEMS;
  protected readonly connectivity = inject(Connectivity);
  private readonly router = inject(Router);

  /**
   * Like a native tab bar: tapping the tab you are on scrolls back to the top; from a screen deeper
   * in the tab, it goes back to the tab's first screen (the link does that).
   */
  protected onTab(path: string): void {
    const current = this.router.url.split(/[?#]/)[0];
    if (current === path) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    } else {
      haptic.tick();
    }
  }
}
