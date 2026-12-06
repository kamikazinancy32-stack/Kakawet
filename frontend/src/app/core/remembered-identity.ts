/**
 * Remembers the last email/username that signed in successfully on THIS device,
 * so the sign-in form can be prefilled next time.
 *
 * Security notes:
 * - Only the identifier is stored - never a password, access code or token.
 *   (The session itself lives in an HTTP-only cookie the browser JS can't read.)
 * - It is saved only after the server accepted the credentials, so a typo or
 *   someone else's failed attempt never overwrites it.
 * - On a shared device, people can opt out ("Remember me" unchecked) or tap
 *   "Not you?" to forget it.
 * - localStorage can be unavailable (privacy modes, blocked storage) - every
 *   access is wrapped so the sign-in page still works without it.
 */
import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'kakawet.lastIdentifier';
const MAX_LENGTH = 254; // longest valid email address

@Injectable({ providedIn: 'root' })
export class RememberedIdentity {
  private readonly _value = signal<string | null>(read());
  /** The remembered email/username, or null. */
  readonly value = this._value.asReadonly();

  remember(identifier: string) {
    const clean = identifier.trim();
    if (!clean || clean.length > MAX_LENGTH) return;
    try {
      localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      /* storage unavailable - remembering is a nice-to-have */
    }
    this._value.set(clean);
  }

  forget() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    this._value.set(null);
  }
}

function read(): string | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY)?.trim();
    return v && v.length <= MAX_LENGTH ? v : null;
  } catch {
    return null;
  }
}
