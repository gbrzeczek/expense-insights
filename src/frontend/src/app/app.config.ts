import {
  provideHttpClient,
  withInterceptors,
  withXhr,
  withXsrfConfiguration,
} from '@angular/common/http';
import {
  ApplicationConfig,
  EnvironmentProviders,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { unauthorizedInterceptor } from './core/auth/unauthorized.interceptor';
import { xsrfRetryInterceptor } from './core/auth/xsrf-retry.interceptor';
import { offlineCacheInterceptor } from './core/pwa/offline-cache';
import { provideI18n } from './core/i18n/i18n.providers';
import { installPressFeedback } from './core/layout/press';
import { ScrollMemory } from './core/layout/scroll-memory';
import { SwipeBack } from './core/layout/swipe-back';
import { onViewTransitionCreated } from './core/layout/view-transitions';
import { AppUpdates } from './core/pwa/app-updates';
import { TranslatedTitleStrategy } from './core/i18n/translated-title-strategy';

/**
 * HttpClient as the app uses it. XHR rather than fetch: only XHR reports upload progress (the
 * statement import). Angular's XSRF support sends the server's `XSRF-TOKEN` cookie back as the
 * `X-XSRF-TOKEN` header on every state-changing same-origin request; a change rejected for a
 * missing token is sent once more with a fresh one. The offline cache is the
 * innermost interceptor, so a cached answer still passes the others.
 */
export function provideApiClient(): EnvironmentProviders {
  return provideHttpClient(
    withXhr(),
    withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
    withInterceptors([unauthorizedInterceptor, xsrfRetryInterceptor, offlineCacheInterceptor]),
  );
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideApiClient(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Positions are handled by ScrollMemory, which needs the router's Scroll events.
      withInMemoryScrolling({ scrollPositionRestoration: 'disabled' }),
      withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated }),
    ),
    { provide: TitleStrategy, useClass: TranslatedTitleStrategy },
    provideI18n(),
    // `sw.js` adds the share target to Angular's `ngsw-worker.js` (see public/sw.js).
    provideServiceWorker('sw.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => {
      inject(AppUpdates).start();
      inject(ScrollMemory).start();
      inject(SwipeBack).install();
      installPressFeedback();
    }),
  ],
};
