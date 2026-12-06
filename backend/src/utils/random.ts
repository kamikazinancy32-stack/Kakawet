/**
 * Unbiased, cryptographically secure randomness for draws.
 *
 * Why not Math.random()? Math.random() is predictable - with enough outputs an
 * attacker can reconstruct its internal state. `crypto.randomInt` uses the
 * operating system's secure random generator and has no modulo bias.
 */
import { randomInt } from 'node:crypto';

/** Fisher–Yates shuffle: every ordering is equally likely. Returns a new array. */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1); // 0 <= j <= i
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/**
 * Secret Santa pairing as a "derangement": a shuffle where nobody stays in their
 * own position, i.e. nobody draws themselves.
 *
 * We shuffle and simply try again if anyone got themselves ("rejection sampling").
 * This makes EVERY valid derangement equally likely (no hidden patterns such as
 * "A always gives to the next person in the list"). On average it needs about
 * e ≈ 2.72 attempts, so it is fast even for thousands of participants.
 *
 * Returns pairs where each giver appears exactly once and each recipient appears
 * exactly once, and giver !== recipient.
 */
export function generateDerangement<T>(participants: readonly T[]): Array<{ giver: T; recipient: T }> {
  const n = participants.length;
  if (n < 2) throw new Error('At least two participants are required for a draw.');
  if (new Set(participants).size !== n) throw new Error('Participants must be unique.');

  for (let attempt = 0; attempt < 10_000; attempt++) {
    const recipients = secureShuffle(participants);
    if (recipients.every((r, i) => r !== participants[i])) {
      return participants.map((giver, i) => ({ giver, recipient: recipients[i]! }));
    }
  }
  // Statistically unreachable (probability ≈ 0.63^10000), but never loop forever.
  throw new Error('Could not generate a valid draw.');
}
