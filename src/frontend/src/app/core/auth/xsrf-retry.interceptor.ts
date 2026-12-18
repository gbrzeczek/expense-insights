import {
  HttpClient,
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { ME_URL } from './auth.models';

/** Marks a request that is already the retry, so a second rejection is not retried again. */
const XSRF_RETRIED = new HttpContextToken<boolean>(() => false);

/** The server's problem code for a missing or invalid XSRF token (`Xsrf.cs`). */
export const ANTIFORGERY_CODE = 'antiforgery';

export function isAntiforgeryRejection(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 400 &&
    (error.error as { code?: unknown } | null)?.code === ANTIFORGERY_CODE
  );
}

/**
 * The XSRF cookie can be gone while the session lives on: it is a browser-session cookie, and an
 * installed app on a phone may drop those when it is closed. `GET /api/me` issues a new one, so a
 * rejected change asks for it and is sent once more. The retry goes through `HttpClient` again, not
 * `next`, so Angular's XSRF step reads the new cookie into the header.
 */
export const xsrfRetryInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.context.get(XSRF_RETRIED) || !request.url.startsWith('/api/')) {
    return next(request);
  }
  const http = inject(HttpClient);
  return next(request).pipe(
    catchError((error: unknown) =>
      isAntiforgeryRejection(error)
        ? http
            .get(ME_URL)
            .pipe(
              switchMap(() =>
                http.request(request.clone({ context: request.context.set(XSRF_RETRIED, true) })),
              ),
            )
        : throwError(() => error),
    ),
  );
};
