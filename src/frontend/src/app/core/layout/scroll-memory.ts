import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Router, Scroll } from '@angular/router';
import { filter } from 'rxjs';

/** How long Back waits for a page's data to make it tall enough to scroll back. */
const RESTORE_WAIT_MS = 1500;
const RESTORE_STEP_MS = 50;

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}

/**
 * Scroll positions like an app's: Back returns to where the page was left, a new page starts at
 * the top, and changing only the query (another month, a filter) keeps the position. The router's
 * own restoration would scroll to the top on every query change and restore before the page's data
 * has loaded. Needs `withInMemoryScrolling({ scrollPositionRestoration: 'disabled' })`, which still
 * emits the `Scroll` events with the saved positions.
 */
@Injectable({ providedIn: 'root' })
export class ScrollMemory {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private lastPath: string | null = null;
  private pending: ReturnType<typeof setTimeout> | undefined;

  start(): void {
    this.router.events.pipe(filter((e): e is Scroll => e instanceof Scroll)).subscribe((e) => {
      const event = e.routerEvent;
      const url = 'urlAfterRedirects' in event ? event.urlAfterRedirects : event.url;
      const path = pathOf(url);
      clearTimeout(this.pending);
      if (e.position) {
        this.restore(e.position[1], Date.now());
      } else if (path !== this.lastPath && this.lastPath !== null) {
        this.document.defaultView?.scrollTo(0, 0);
      }
      this.lastPath = path;
    });
  }

  private restore(y: number, since: number): void {
    const view = this.document.defaultView;
    if (!view) {
      return;
    }
    const reachable = this.document.documentElement.scrollHeight - view.innerHeight >= y;
    if (reachable || Date.now() - since >= RESTORE_WAIT_MS) {
      view.scrollTo(0, y);
      return;
    }
    this.pending = setTimeout(() => this.restore(y, since), RESTORE_STEP_MS);
  }
}
