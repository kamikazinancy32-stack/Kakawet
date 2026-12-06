/**
 * CSRF protection ("double-submit cookie").
 *
 * The danger: because the browser sends our session cookie automatically, a
 * malicious website could try to submit a form to our API on your behalf.
 *
 * The defence:
 *  1. We give the browser a random `XSRF-TOKEN` cookie that page JavaScript CAN read.
 *  2. Angular's HttpClient automatically copies it into an `X-XSRF-TOKEN` header
 *     on every POST/PUT/PATCH/DELETE.
 *  3. We reject state-changing requests whose header does not match the cookie.
 *
 * Another website cannot read our cookies, so it cannot produce the matching header.
 * (SameSite=Lax cookies add a second layer of protection.)
 */
import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { randomToken } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export const CSRF_COOKIE = 'XSRF-TOKEN';
export const CSRF_HEADER = 'x-xsrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  let cookieToken: unknown = req.cookies?.[CSRF_COOKIE];

  if (typeof cookieToken !== 'string' || cookieToken.length < 20) {
    cookieToken = randomToken(24);
    res.cookie(CSRF_COOKIE, cookieToken, {
      httpOnly: false, // must be readable by Angular
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      path: '/',
    });
  }

  if (SAFE_METHODS.has(req.method)) return next();

  const headerToken = req.get(CSRF_HEADER);
  if (!headerToken || !safeEqual(headerToken, cookieToken as string)) {
    return next(new AppError(403, 'CSRF_TOKEN_INVALID', 'Your session security token is missing or expired. Please refresh the page.'));
  }
  next();
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
