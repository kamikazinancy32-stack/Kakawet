/**
 * Accounts, passwords and sessions.
 *
 * Passwords are hashed with Argon2id - a deliberately slow, memory-hard
 * algorithm, so even if the database leaked, passwords would be very expensive
 * to crack. We never store or log plain passwords.
 */
import argon2 from 'argon2';
import type { Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { randomToken, sha256 } from '../utils/crypto.js';
import { AppError, badRequest, conflict, forbidden } from '../utils/errors.js';

export const SESSION_COOKIE = 'kk_session';

/** Only these user fields are ever sent to the browser. */
export const selfUserSelect = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  accountType: true,
  platformRole: true,
  mustSetPassword: true,
  emailNotifications: true,
  createdAt: true,
} as const;

export const hashPassword = (plain: string) => argon2.hash(plain, { type: argon2.argon2id });

// A real hash of a random string, used to make "unknown user" take as long as
// "wrong password" - so attackers can't discover which emails are registered.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomToken()));

export async function register(input: { email: string; password: string; displayName: string }) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');

  return prisma.user.create({
    data: {
      email: input.email,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
    },
    select: selfUserSelect,
  });
}

export async function verifyCredentials(identifier: string, password: string) {
  const user = await prisma.user.findFirst({
    where: identifier.includes('@') ? { email: identifier } : { username: identifier },
    select: { id: true, passwordHash: true, status: true },
  });

  const valid = await argon2.verify(user?.passwordHash ?? (await getDummyHash()), password);
  if (!user || !user.passwordHash || !valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email/username or password.');
  }
  if (user.status !== 'ACTIVE') throw forbidden('This account has been suspended.');

  return prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: selfUserSelect });
}

export async function createSession(res: Response, userId: string, userAgent?: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: { tokenHash: sha256(token), userId, expiresAt, userAgent: userAgent?.slice(0, 255) },
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript cannot read it
    secure: env.COOKIE_SECURE, // HTTPS-only in production
    sameSite: 'lax', // not sent on cross-site form posts
    path: '/',
    expires: expiresAt,
  });
}

export async function destroySession(res: Response, sessionId?: string) {
  if (sessionId) await prisma.session.deleteMany({ where: { id: sessionId } });
  res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: env.COOKIE_SECURE });
}

export async function getSelf(userId: string) {
  return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: selfUserSelect });
}

/** Managed profiles: replace the one-time access code with a private password. */
export async function setInitialPassword(userId: string, currentSessionId: string, newPassword: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mustSetPassword: true } });
  if (!user.mustSetPassword) throw badRequest('PASSWORD_ALREADY_SET', 'Your password is already set. Use "Change password" instead.');

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(newPassword), mustSetPassword: false },
    }),
    // Sign out every OTHER session - e.g. if someone else used the access code.
    prisma.session.deleteMany({ where: { userId, id: { not: currentSessionId } } }),
  ]);
  return getSelf(userId);
}

export async function changePassword(userId: string, currentSessionId: string, current: string, next: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  if (!user.passwordHash || !(await argon2.verify(user.passwordHash, current))) {
    throw badRequest('WRONG_PASSWORD', 'Your current password is incorrect.');
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } }),
    prisma.session.deleteMany({ where: { userId, id: { not: currentSessionId } } }),
  ]);
}

export async function signOutOtherSessions(userId: string, currentSessionId: string) {
  const { count } = await prisma.session.deleteMany({ where: { userId, id: { not: currentSessionId } } });
  return count;
}

export async function updateProfile(
  userId: string,
  data: { displayName?: string; avatarUrl?: string | null; emailNotifications?: boolean },
) {
  return prisma.user.update({ where: { id: userId }, data, select: selfUserSelect });
}
