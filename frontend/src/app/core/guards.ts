/**
 * Route guards decide which PAGES to show. They improve the experience
 * (e.g. send you to /login), but they are not security: the API enforces access.
 */
import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth.store';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  if (auth.needsPasswordSetup()) return router.createUrlTree(['/set-password']);
  return true;
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  return auth.isLoggedIn() ? inject(Router).createUrlTree(['/dashboard']) : true;
};

export const passwordSetupGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (!auth.isLoggedIn()) return router.createUrlTree(['/login']);
  return auth.needsPasswordSetup() ? true : router.createUrlTree(['/dashboard']);
};

export const platformAdminGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  return auth.isPlatformAdmin() ? true : inject(Router).createUrlTree(['/dashboard']);
};
