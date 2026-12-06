/**
 * White Elephant.
 *
 * Everyone brings ONE wrapped gift to a shared pile. Players take turns in a
 * random order: on your turn you either unwrap a gift from the pile or "steal"
 * an already-unwrapped gift from someone (who then picks again).
 *
 * There are no secret assignments, so nothing here touches the assignments
 * table. The backend draws a fair random TURN ORDER, which is visible to all
 * participants. Odd numbers of players are fine in this mode.
 */
import type { Tx } from '../../lib/prisma.js';
import { secureShuffle } from '../../utils/random.js';
import type { DrawValidation, GameModeStrategy } from './index.js';

export const whiteElephantStrategy: GameModeStrategy = {
  validateParticipantCount(count: number): DrawValidation {
    if (count < 2) {
      return { ok: false, code: 'NOT_ENOUGH_PARTICIPANTS', message: 'At least 2 participants are needed for a White Elephant exchange.' };
    }
    return { ok: true };
  },

  async executeDraw(tx: Tx, eventId: string, participantIds: string[]) {
    const order = secureShuffle(participantIds);
    await tx.whiteElephantTurn.createMany({
      data: order.map((participantId, index) => ({ eventId, participantId, position: index + 1 })),
    });
  },
};
