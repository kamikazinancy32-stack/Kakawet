/**
 * Pure unit tests: randomness, pairing rules, time-zone conversion.
 */
import { describe, expect, it } from 'vitest';
import { validateSecretSantaCount } from '../src/services/game-modes/secret-santa.js';
import { generateDerangement, secureShuffle } from '../src/utils/random.js';
import { utcToZonedWallTime, zonedWallTimeToUtc } from '../src/utils/time.js';

describe('generateDerangement (Secret Santa pairing)', () => {
  it.each([2, 4, 6, 10, 50, 500])('produces a valid one-to-one pairing for %i participants', (n) => {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    for (let run = 0; run < 25; run++) {
      const pairs = generateDerangement(ids);
      expect(pairs).toHaveLength(n);
      // every participant gives exactly once
      expect(new Set(pairs.map((p) => p.giver))).toEqual(new Set(ids));
      // every participant receives exactly once (nobody left out, no duplicates)
      expect(new Set(pairs.map((p) => p.recipient))).toEqual(new Set(ids));
      // nobody gets themselves
      for (const p of pairs) expect(p.giver).not.toBe(p.recipient);
    }
  });

  it('is not biased towards a fixed pattern (all 9 derangements of 4 people appear)', () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const key = generateDerangement(['a', 'b', 'c', 'd']).map((p) => p.recipient).join('');
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect(seen.size).toBe(9);
    // each of the 9 should appear roughly 3000/9 ≈ 333 times
    for (const count of seen.values()) expect(count).toBeGreaterThan(200);
  });

  it('rejects fewer than 2 participants and duplicates', () => {
    expect(() => generateDerangement(['solo'])).toThrow();
    expect(() => generateDerangement(['a', 'a'])).toThrow();
  });

  it('secureShuffle keeps all elements', () => {
    const input = [1, 2, 3, 4, 5, 6, 7];
    expect(secureShuffle(input).sort()).toEqual(input);
  });
});

describe('Secret Santa participant-count rule', () => {
  it('requires an even number with the exact product message', () => {
    const result = validateSecretSantaCount(7);
    expect(result).toEqual({
      ok: false,
      code: 'ODD_PARTICIPANT_COUNT',
      message: 'There are currently 7 participants. An even number is required for this exchange. Please add or remove a participant before drawing.',
    });
  });
  it('requires at least two participants', () => {
    expect(validateSecretSantaCount(0).ok).toBe(false);
    expect(validateSecretSantaCount(1)).toMatchObject({ code: 'NOT_ENOUGH_PARTICIPANTS' });
  });
  it('accepts even counts', () => {
    expect(validateSecretSantaCount(2).ok).toBe(true);
    expect(validateSecretSantaCount(8).ok).toBe(true);
  });
});

describe('time-zone conversion', () => {
  it('converts wall-clock time in a zone to UTC', () => {
    expect(zonedWallTimeToUtc('2026-12-24T18:00', 'Africa/Kigali').toISOString()).toBe('2026-12-24T16:00:00.000Z');
    expect(zonedWallTimeToUtc('2026-07-01T09:30', 'America/New_York').toISOString()).toBe('2026-07-01T13:30:00.000Z');
    expect(zonedWallTimeToUtc('2026-12-01T09:30', 'America/New_York').toISOString()).toBe('2026-12-01T14:30:00.000Z');
  });
  it('round-trips', () => {
    const d = zonedWallTimeToUtc('2027-03-15T07:45', 'Asia/Tokyo');
    expect(utcToZonedWallTime(d, 'Asia/Tokyo')).toBe('2027-03-15T07:45');
  });
});
