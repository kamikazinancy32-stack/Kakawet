/**
 * Secret Santa (one-to-one pairing).
 *
 * Product rules: at least 2 participants and an EVEN number of participants.
 * Everybody gives exactly one gift and receives exactly one gift; nobody draws
 * themselves. The pairing is a uniformly random derangement (see utils/random.ts).
 */
import type { Tx } from '../../lib/prisma.js';
import { generateDerangement } from '../../utils/random.js';
import type { DrawValidation, GameModeStrategy } from './index.js';

export function validateSecretSantaCount(count: number): DrawValidation {
  if (count < 2) {
    return {
      ok: false,
      code: 'NOT_ENOUGH_PARTICIPANTS',
      message: `There ${count === 1 ? 'is currently 1 participant' : `are currently ${count} participants`}. At least 2 are needed for a draw.`,
    };
  }
  if (count % 2 !== 0) {
    return {
      ok: false,
      code: 'ODD_PARTICIPANT_COUNT',
      message: `There are currently ${count} participants. An even number is required for this exchange. Please add or remove a participant before drawing.`,
    };
  }
  return { ok: true };
}

export const secretSantaStrategy: GameModeStrategy = {
  validateParticipantCount: validateSecretSantaCount,

  async executeDraw(tx: Tx, eventId: string, participantIds: string[]) {
    const pairs = generateDerangement(participantIds);
    // All assignments are inserted together in ONE statement inside the draw
    // transaction: either everybody gets an assignment, or nobody does.
    await tx.assignment.createMany({
      data: pairs.map(({ giver, recipient }) => ({ eventId, giverId: giver, recipientId: recipient })),
    });
  },
};
