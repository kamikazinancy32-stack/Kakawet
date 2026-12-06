/**
 * Security helpers built on Node's `crypto` module (cryptographically secure randomness).
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';

/** A long random secret, URL-safe. 32 bytes = 256 bits: impossible to guess. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** One-way hash used for storing tokens. We store hashes, never the tokens themselves. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// No 0/O/1/I/L to avoid confusion when reading a code out loud.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Human-friendly code like "K7QM-X9P4" (≈ 40 bits of randomness). */
export function randomCode(groups = 2, groupLength = 4): string {
  const parts: string[] = [];
  for (let g = 0; g < groups; g++) {
    let part = '';
    for (let i = 0; i < groupLength; i++) part += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    parts.push(part);
  }
  return parts.join('-');
}

/** Codes are case/space/dash-insensitive when typed in. */
export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
