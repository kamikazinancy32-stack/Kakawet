/**
 * Rate limiting slows down brute-force attacks (password guessing, invitation
 * code guessing). Counters live in memory - fine for a single server.
 * With several servers, plug in a shared store such as Redis.
 */
import { rateLimit } from 'express-rate-limit';
import { isTest } from '../config/env.js';

const message = (msg: string) => ({ error: { code: 'RATE_LIMITED', message: msg } });

/** Tests run hundreds of requests quickly; rate limiting is disabled unless explicitly tested. */
const skip = () => isTest && process.env.ENABLE_RATE_LIMIT_IN_TESTS !== 'true';

export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip,
  message: message('Too many requests. Please slow down.'),
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip,
  message: message('Too many sign-in attempts. Please wait a few minutes and try again.'),
});

export const invitationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip,
  message: message('Too many invitation attempts. Please wait a few minutes and try again.'),
});
