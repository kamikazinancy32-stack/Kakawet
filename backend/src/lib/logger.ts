/**
 * Structured logger. `redact` makes sure secrets never end up in logs even if
 * someone accidentally logs a request with cookies or a password in it.
 *
 * RULE: never log assignment pairs (who gifts whom). Log only ids/counts.
 */
import { pino } from 'pino';
import { isProduction, isTest } from '../config/env.js';

export const logger = pino({
  level: isTest ? 'silent' : isProduction ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-xsrf-token"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.accessCode',
    ],
    censor: '[redacted]',
  },
  ...(isProduction || isTest
    ? {}
    : { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } } }),
});
