import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Me } from './auth.models';
import { Session } from './session';

/**
 * The user, or `undefined` when the server can't be reached and nothing is cached (the first open
 * of the app while offline). Offline with a cached session, `Session` answers from the cache.
 */
async function currentUser(session: Session): Promise<Me | null | undefined> {
  try {
    return await session.ensureLoaded();
  } catch {
    return undefined;
  }
}

/** Signed-in users only; everyone else goes to the login page and comes back afterwards. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  const user = await currentUser(inject(Session));
  return user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** The login page is for signed-out visitors (and for anyone when the server can't be reached). */
export const guestGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await currentUser(inject(Session));
  return user ? router.createUrlTree(['/']) : true;
};

/** Owner-only screens (invitations). The API enforces this too. */
export const ownerGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await currentUser(inject(Session));
  return user?.role === 'owner' ? true : router.createUrlTree(['/account']);
};
