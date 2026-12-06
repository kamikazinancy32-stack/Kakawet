/**
 * AUTHENTICATION = "who are you?"
 *
 * After login the browser stores a random session token in an HTTP-only cookie
 * (JavaScript in the page cannot read it, which protects it from XSS theft).
 * On every request, `loadSession` looks up the token's hash in the `sessions`
 * table and attaches the user to `req.user`.
 *
 * AUTHORIZATION ("are you allowed to do this?") happens later, in the services,
 * e.g. "is this user an admin of THIS group?".
 */
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { sha256 } from '../utils/crypto.js';
import { AppError, forbidden, unauthorized } from '../utils/errors.js';
import { SESSION_COOKIE } from '../services/auth.service.js';
import type { AccountType, PlatformRole } from '../generated/prisma/enums.js';

export interface AuthUser {
  id: string;
  displayName: string;
  platformRole: PlatformRole;
  accountType: AccountType;
  mustSetPassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export async function loadSession(req: Request, _res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20) return next();

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        select: { id: true, displayName: true, platformRole: true, accountType: true, mustSetPassword: true, status: true },
      },
    },
  });

  const now = new Date();
  if (!session || session.expiresAt <= now || session.user.status !== 'ACTIVE') return next();

  const { status: _status, ...user } = session.user;
  req.user = user;
  req.sessionId = session.id;

  // Record activity occasionally (not on every request, to save database writes).
  if (now.getTime() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } }).catch(() => {});
  }
  next();
}

/** Blocks anonymous requests. Managed profiles must first replace their one-time code. */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  if (req.user.mustSetPassword) {
    return next(
      new AppError(403, 'PASSWORD_SETUP_REQUIRED', 'Please choose your own private password before continuing.'),
    );
  }
  next();
}

/** Like requireAuth, but lets a managed profile through to set its first password. */
export function requireAuthAllowingSetup(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  next();
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  if (req.user.platformRole !== 'PLATFORM_ADMIN') return next(forbidden());
  next();
}

/** For use inside controllers after requireAuth: returns the signed-in user (typed). */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
