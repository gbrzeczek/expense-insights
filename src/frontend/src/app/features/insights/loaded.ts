import { inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  catchError,
  combineLatest,
  defer,
  finalize,
  map,
  merge,
  Observable,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import { Connectivity } from '../../core/pwa/connectivity';
import { Snackbar } from '../../shared/ui/snackbar';

export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'error' }
  /** `refreshing`: newer data is on its way; this is what was shown before. */
  | { status: 'ready'; data: T; refreshing: boolean };

/**
 * Loads again whenever the route parameters change (or on retry, or when the app asks pages to
 * refresh), dropping a stale request. Once something has loaded, a new load keeps it on screen
 * (`refreshing`) instead of going back to `loading`, so the page never collapses while the next
 * month arrives. A failed reload keeps that data and says so in the snackbar. Call it in an injection context (a field initializer).
 */
export function loadOn<P, T>(
  params: Observable<P>,
  retry: Observable<unknown>,
  load: (params: P) => Observable<T>,
): Signal<Loaded<T>> {
  let last: T | null = null;
  const connectivity = inject(Connectivity);
  const refresh = connectivity.refresh$;
  const snackbar = inject(Snackbar);
  const transloco = inject(TranslocoService);
  return toSignal(
    combineLatest([params, merge(retry, refresh).pipe(startWith(null))]).pipe(
      switchMap(([p]) =>
        defer(() => {
          connectivity.pending.update((n) => n + 1);
          return load(p);
        }).pipe(
          finalize(() => connectivity.pending.update((n) => Math.max(0, n - 1))),
          map((data): Loaded<T> => {
            last = data;
            return { status: 'ready', data, refreshing: false };
          }),
          catchError(() => {
            if (last === null) {
              return of<Loaded<T>>({ status: 'error' });
            }
            snackbar.show({ text: transloco.translate('common.reloadFailed') });
            return of<Loaded<T>>({ status: 'ready', data: last, refreshing: false });
          }),
          startWith<Loaded<T>>(
            last === null
              ? { status: 'loading' }
              : { status: 'ready', data: last, refreshing: true },
          ),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } },
  );
}

/** True while a page shows older data and newer data is loading. */
export function isRefreshing<T>(state: Loaded<T>): boolean {
  return state.status === 'ready' && state.refreshing;
}
