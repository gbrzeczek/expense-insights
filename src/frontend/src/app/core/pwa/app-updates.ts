import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { NavigationError, Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { TranslocoService } from '@jsverse/transloco';
import { filter } from 'rxjs';
import { Snackbar } from '../../shared/ui/snackbar';

/** An installed app can stay open for days: look for a new version when it comes back, this often. */
export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** At most one automatic reload for a missing code chunk in this long. */
export const CHUNK_RELOAD_COOLDOWN_MS = 30_000;
const CHUNK_RELOAD_KEY = 'expense-insights.chunkReloadAt';

const CHUNK_ERRORS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /loading chunk [\w-]+ failed/i,
];

/** A lazy route's code that is gone from the server, typically after a deploy. */
export function isChunkLoadError(error: unknown): boolean {
  const message =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : '';
  return CHUNK_ERRORS.some((pattern) => pattern.test(message));
}

/**
 * New versions: the service worker downloads them in the background; when one is ready, the
 * snackbar offers "Odśwież" (it stays until used). A broken service worker state reloads the app,
 * and so does (once, with a cooldown) a lazy route whose code a deploy removed.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private readonly updates = inject(SwUpdate);
  private readonly snackbar = inject(Snackbar);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private lastCheck = Date.now();

  /** Replaced in tests. */
  reload: (url?: string) => void = (url) =>
    url ? this.document.location.assign(url) : this.document.location.reload();

  start(): void {
    this.router.events
      .pipe(filter((e): e is NavigationError => e instanceof NavigationError))
      .subscribe((e) => {
        if (isChunkLoadError(e.error)) {
          this.reloadOnce(e.url);
        }
      });

    if (!this.updates.isEnabled) {
      return;
    }
    this.updates.versionUpdates.pipe(filter((e) => e.type === 'VERSION_READY')).subscribe(() =>
      this.snackbar.show({
        text: this.transloco.translate('pwa.updateReady'),
        actionLabel: this.transloco.translate('pwa.reload'),
        action: () => void this.activate(),
        persistent: true,
      }),
    );
    this.updates.unrecoverable.subscribe(() => this.reload());

    const onVisible = () => {
      if (
        this.document.visibilityState === 'visible' &&
        Date.now() - this.lastCheck >= UPDATE_CHECK_INTERVAL_MS
      ) {
        this.lastCheck = Date.now();
        this.updates.checkForUpdate().catch(() => undefined);
      }
    };
    this.document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() =>
      this.document.removeEventListener('visibilitychange', onVisible),
    );
  }

  /** Switches to the downloaded version and reloads into it. */
  async activate(): Promise<void> {
    try {
      await this.updates.activateUpdate();
    } catch {
      // Reloading still picks the new version up once the old worker lets go.
    }
    this.reload();
  }

  private reloadOnce(url: string): void {
    const storage = this.document.defaultView?.sessionStorage;
    const now = Date.now();
    try {
      const last = Number(storage?.getItem(CHUNK_RELOAD_KEY) ?? 0);
      if (now - last < CHUNK_RELOAD_COOLDOWN_MS) {
        return;
      }
      storage?.setItem(CHUNK_RELOAD_KEY, String(now));
    } catch {
      // Without storage there is no loop guard: don't reload.
      return;
    }
    this.reload(url);
  }
}
