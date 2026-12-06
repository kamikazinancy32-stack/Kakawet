/**
 * An HTTP interceptor sees every request/response. This one reacts to
 * "401 Unauthenticated" (e.g. the session expired) by clearing the local user
 * and sending the person to the login page.
 */
import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthStore } from './auth.store';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: unknown) => {
      const isAuthProbe = req.url.endsWith('/auth/me') || req.url.endsWith('/auth/login');
      if (err instanceof HttpErrorResponse && err.status === 401 && !isAuthProbe && auth.isLoggedIn()) {
        auth.clear();
        void router.navigate(['/login'], { queryParams: { returnUrl: router.url, expired: 1 } });
      }
      if (err instanceof HttpErrorResponse && err.error?.error?.code === 'PASSWORD_SETUP_REQUIRED') {
        void router.navigateByUrl('/set-password');
      }
      return throwError(() => err);
    }),
  );
};
