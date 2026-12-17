import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import {
  catchError,
  from,
  Observable,
  switchMap,
  tap,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';
import { Connectivity } from './connectivity';

/** The Cache Storage cache with the last answers of the API's read endpoints. */
export const OFFLINE_CACHE = 'expense-insights-api-v1';

/** How long a read may take before the cached answer is shown instead. */
export const OFFLINE_TIMEOUT_MS = 8000;

/** Reads that are not data worth keeping: sign-in flows and exports. */
const NOT_CACHED = [/^\/api\/auth\//, /^\/api\/classification\/labels/];

function cacheable(request: HttpRequest<unknown>): boolean {
  return (
    request.method === 'GET' &&
    request.url.startsWith('/api/') &&
    request.responseType === 'json' &&
    !NOT_CACHED.some((pattern) => pattern.test(request.url))
  );
}

/** No answer from the server at all (offline, Tailscale off, server down), as opposed to an error it sent. */
export function isUnreachable(error: unknown): boolean {
  return (
    error instanceof TimeoutError ||
    (error instanceof HttpErrorResponse &&
      (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504))
  );
}

function hasCaches(): boolean {
  return typeof caches !== 'undefined';
}

async function remember(url: string, body: unknown): Promise<void> {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.put(
      url,
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
    );
  } catch {
    // Storage full or unavailable: the app works without the cache.
  }
}

async function recall(url: string): Promise<unknown | undefined> {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    const hit = await cache.match(url);
    return hit ? await hit.json() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Network first for the API's reads; the last answer is kept on the device and shown when the
 * server can't be reached (no connection, Tailscale off, a read taking longer than
 * {@link OFFLINE_TIMEOUT_MS}). Writes are never cached and fail as before. The cache belongs to the
 * signed-in user and is cleared on sign-out and account deletion ({@link clearOfflineCache}).
 */
export const offlineCacheInterceptor: HttpInterceptorFn = (
  request: HttpRequest<unknown>,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> => {
  if (!cacheable(request) || !hasCaches()) {
    return next(request);
  }
  const connectivity = inject(Connectivity);
  const url = request.urlWithParams;
  return next(request).pipe(
    timeout({ first: OFFLINE_TIMEOUT_MS }),
    tap((event) => {
      if (event instanceof HttpResponse && event.ok) {
        connectivity.offline.set(false);
        void remember(url, event.body);
      }
    }),
    catchError((error: unknown) => {
      if (!isUnreachable(error)) {
        return throwError(() => error);
      }
      return from(recall(url)).pipe(
        switchMap((body) => {
          if (body === undefined) {
            return throwError(() => error);
          }
          connectivity.offline.set(true);
          return [new HttpResponse({ body, status: 200, url })];
        }),
      );
    }),
  );
};

/** Forgets every cached answer (sign-out, account deletion). */
export async function clearOfflineCache(): Promise<void> {
  if (!hasCaches()) {
    return;
  }
  try {
    await caches.delete(OFFLINE_CACHE);
  } catch {
    // Nothing to clear.
  }
}
