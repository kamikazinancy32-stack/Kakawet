/**
 * GAME MODES use the "strategy pattern": each mode implements the same small
 * interface, and the draw engine (draw.service.ts) doesn't need to know the
 * rules of any specific mode. Adding a new mode = adding a new strategy file.
 *
 *  • SECRET_SANTA   -> secret one-to-one assignments (assignments table)
 *  • WHITE_ELEPHANT -> a public random turn order (white_elephant_turns table);
 *                      gifts are opened/stolen in person following that order.
 */
import type { GameMode } from '../../generated/prisma/enums.js';
import type { Tx } from '../../lib/prisma.js';
import { secretSantaStrategy } from './secret-santa.js';
import { whiteElephantStrategy } from './white-elephant.js';

export type DrawValidation = { ok: true } | { ok: false; code: string; message: string };

export interface GameModeStrategy {
  /** Called before every draw attempt and whenever participants change. */
  validateParticipantCount(count: number): DrawValidation;
  /** Persists the draw result. Runs inside the draw transaction. */
  executeDraw(tx: Tx, eventId: string, participantIds: string[]): Promise<void>;
}

const strategies: Record<GameMode, GameModeStrategy> = {
  SECRET_SANTA: secretSantaStrategy,
  WHITE_ELEPHANT: whiteElephantStrategy,
};

export function getGameModeStrategy(mode: GameMode): GameModeStrategy {
  return strategies[mode];
}
