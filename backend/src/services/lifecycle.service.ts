/**
 * Event lifecycle (time-driven status changes).
 *
 *   DRAFT ──publish──▶ REGISTRATION_OPEN ──(registration closes)──▶ SCHEDULED ──(draw time)──▶ DRAW_COMPLETED ──(exchange time)──▶ EXCHANGE_COMPLETED
 *                                                    │                  ▲
 *                                                    ▼                  │ organiser fixes participants
 *                                          REGISTRATION_CLOSED ─────────┘  (e.g. odd number for Secret Santa)
 *
 *   Any status before DRAW_COMPLETED ──cancel──▶ CANCELLED
 *
 * SCHEDULED means "registration is over and the participant list is valid, the
 * draw will run automatically at drawAt". REGISTRATION_CLOSED means "registration
 * is over but the draw cannot run yet" - `drawBlockedReason` explains why.
 */
import type { EventStatus } from '../generated/prisma/enums.js';
import { prisma } from '../lib/prisma.js';
import { lockEvent } from './access.service.js';
import { getGameModeStrategy } from './game-modes/index.js';
import { notifyGroupAdmins } from './notification.service.js';

const POST_REGISTRATION: EventStatus[] = ['REGISTRATION_CLOSED', 'SCHEDULED'];

/**
 * Re-evaluates an event whose registration has ended: is the participant list
 * valid for a draw? Sets SCHEDULED or REGISTRATION_CLOSED accordingly.
 */
export async function evaluateClosedRegistration(
  eventId: string,
  options: { notifyIfBlocked?: boolean; now?: Date } = {},
) {
  const now = options.now ?? new Date();
  const result = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
    const registrationEnded = event.registrationClosesAt <= now;
    const eligible = POST_REGISTRATION.includes(event.status) || (event.status === 'REGISTRATION_OPEN' && registrationEnded);
    if (!eligible) return null;

    const count = await tx.eventParticipant.count({ where: { eventId } });
    const validation = getGameModeStrategy(event.gameMode).validateParticipantCount(count);
    const status: EventStatus = validation.ok ? 'SCHEDULED' : 'REGISTRATION_CLOSED';
    const drawBlockedReason = validation.ok ? null : validation.message;
    await tx.event.update({ where: { id: eventId }, data: { status, drawBlockedReason } });

    // A previously blocked draw job becomes runnable again once things are valid.
    if (validation.ok) {
      await tx.drawJob.updateMany({ where: { eventId, status: 'BLOCKED' }, data: { status: 'PENDING', lastError: null } });
    }
    const newlyBlocked = !validation.ok && event.drawBlockedReason !== drawBlockedReason;
    return { event, validation, newlyBlocked };
  });

  if (result?.newlyBlocked && options.notifyIfBlocked && !result.validation.ok) {
    await notifyGroupAdmins(
      result.event.groupId,
      {
        type: 'DRAW_BLOCKED',
        title: `Action needed: ${result.event.name}`,
        body: result.validation.message,
        link: `/events/${eventId}`,
      },
      { email: true },
    );
  }
  return result;
}

/** Called after any participant join/leave/add/remove. */
export async function recomputeAfterParticipantChange(eventId: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { status: true } });
  if (event && POST_REGISTRATION.includes(event.status)) {
    await evaluateClosedRegistration(eventId, { notifyIfBlocked: true });
  }
}

/** Scheduler step: close registration for events whose closing time has passed. */
export async function closeDueRegistrations(now: Date) {
  const due = await prisma.event.findMany({
    where: { status: 'REGISTRATION_OPEN', registrationClosesAt: { lte: now } },
    select: { id: true },
    take: 200,
  });
  for (const { id } of due) await evaluateClosedRegistration(id, { notifyIfBlocked: true, now });
  return due.length;
}

/** Scheduler step: mark exchanges as completed once the exchange date has passed. */
export async function completeDueExchanges(now: Date) {
  const { count } = await prisma.event.updateMany({
    where: { status: 'DRAW_COMPLETED', exchangeAt: { lte: now } },
    data: { status: 'EXCHANGE_COMPLETED' },
  });
  return count;
}
