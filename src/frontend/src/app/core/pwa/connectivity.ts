import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

/** After this long in the background, coming back to the app reloads what is on screen. */
export const STALE_AFTER_MS = 5 * 60 * 1000;

/**
 * Whether the app is showing data from the device instead of the server, and when what is on
 * screen should be loaded again: when the connection comes back, and when the app returns to the
 * foreground after a while (an installed PWA has no pull-to-refresh).
 */
@Injectable({ providedIn: 'root' })
export class Connectivity {
  /** True while the server can't be reached and answers come from the offline cache. */
  readonly offline = signal(typeof navigator !== 'undefined' && navigator.onLine === false);

  /** Loads in flight that a refresh waits for (pull to refresh shows its spinner until 0). */
  readonly pending = signal(0);

  private readonly refreshSubject = new Subject<void>();
  /** Emits when pages should reload their data. */
  readonly refresh$ = this.refreshSubject.asObservable();

  private hiddenAt: number | null = null;

  constructor() {
    if (typeof window === 'undefined') {
      return;
    }
    const onOnline = () => this.refreshSubject.next();
    const onOffline = () => this.offline.set(true);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
        return;
      }
      const away = this.hiddenAt === null ? 0 : Date.now() - this.hiddenAt;
      this.hiddenAt = null;
      if (away >= STALE_AFTER_MS || this.offline()) {
        this.refreshSubject.next();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  /** Asks the pages on screen to load their data again. */
  refresh(): void {
    this.refreshSubject.next();
  }
}
