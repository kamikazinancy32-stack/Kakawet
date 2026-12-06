/**
 * SECRET ASSIGNMENTS - privacy-critical code.
 *
 * The golden rule: every query in this file filters by the CALLER's own
 * participant id as the GIVER (`giverId = me`). There is deliberately no
 * function anywhere in the codebase that lists an event's assignments, and
 * group administrators get no special treatment here.
 *
 * "Have I been picked?" is answered with a COUNT on `recipientId = me`, and only
 * a boolean leaves this file - never the giver's identity.
 */
import { prisma } from '../lib/prisma.js';
import { AppError, badRequest } from '../utils/errors.js';
import { requireEventAccess, requireParticipant } from './access.service.js';

const DRAWN = new Set(['DRAW_COMPLETED', 'EXCHANGE_COMPLETED']);

async function findMyAssignment(eventId: string, myParticipantId: string) {
  return prisma.assignment.findUnique({
    where: { eventId_giverId: { eventId, giverId: myParticipantId } },
    include: {
      recipient: { select: { id: true, user: { select: { displayName: true, avatarUrl: true } } } },
      giftProgress: { select: { status: true, note: true, updatedAt: true } },
    },
  });
}

async function hasBeenPicked(eventId: string, myParticipantId: string) {
  return (await prisma.assignment.count({ where: { eventId, recipientId: myParticipantId } })) > 0;
}

/** Everything the "my assignment" screen needs. */
export async function getMyAssignment(eventId: string, userId: string) {
  const { event, participant } = await requireParticipant(eventId, userId);
  const base = {
    eventId,
    eventName: event.name,
    gameMode: event.gameMode,
    eventStatus: event.status,
    drawAt: event.drawAt,
    exchangeAt: event.exchangeAt,
    timezone: event.timezone,
    currency: event.currency,
    budgetMinCents: event.budgetMinCents,
    budgetMaxCents: event.budgetMaxCents,
  };

  if (event.gameMode !== 'SECRET_SANTA') {
    return { ...base, assigned: false, picked: false, recipient: null, revealed: false, progress: null };
  }

  const assignment = await findMyAssignment(eventId, participant.id);
  return {
    ...base,
    assigned: Boolean(assignment),
    picked: await hasBeenPicked(eventId, participant.id),
    revealed: Boolean(assignment?.revealedAt),
    recipient: assignment
      ? { displayName: assignment.recipient.user.displayName, avatarUrl: assignment.recipient.user.avatarUrl }
      : null,
    progress: assignment ? (assignment.giftProgress ?? { status: 'NOT_STARTED', note: null, updatedAt: null }) : null,
  };
}

async function requireMyAssignment(eventId: string, userId: string) {
  const { event, participant } = await requireParticipant(eventId, userId);
  if (!DRAWN.has(event.status)) throw new AppError(404, 'NOT_DRAWN_YET', 'The draw has not happened yet.');
  const assignment = await findMyAssignment(eventId, participant.id);
  if (!assignment) throw new AppError(404, 'NO_ASSIGNMENT', 'You do not have an assignment in this event.');
  return { event, participant, assignment };
}

/** Records that the user watched the reveal animation (so next time we show the result directly). */
export async function markRevealed(eventId: string, userId: string) {
  const { assignment } = await requireMyAssignment(eventId, userId);
  if (!assignment.revealedAt) {
    await prisma.assignment.update({ where: { id: assignment.id }, data: { revealedAt: new Date() } });
  }
  return getMyAssignment(eventId, userId);
}

/** The wishlist of the person I am gifting - and nobody else's. */
export async function getRecipientWishlist(eventId: string, userId: string) {
  const { assignment } = await requireMyAssignment(eventId, userId);
  const wishlist = await prisma.wishlist.findUnique({
    where: { participantId: assignment.recipient.id },
    include: { items: { orderBy: { position: 'asc' } } },
  });
  return {
    recipient: { displayName: assignment.recipient.user.displayName, avatarUrl: assignment.recipient.user.avatarUrl },
    items: (wishlist?.items ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      description: i.description,
      imageUrl: i.imageUrl,
      priceCents: i.priceCents,
      url: i.url,
      position: i.position,
      createdAt: i.createdAt,
    })),
  };
}

export async function updateGiftProgress(eventId: string, userId: string, input: { status: string; note: string | null }) {
  const { assignment } = await requireMyAssignment(eventId, userId);
  return prisma.giftProgress.upsert({
    where: { assignmentId: assignment.id },
    create: { assignmentId: assignment.id, status: input.status as never, note: input.note },
    update: { status: input.status as never, note: input.note },
    select: { status: true, note: true, updatedAt: true },
  });
}

/** All of MY assignments across all my events (gift-progress page / dashboard). */
export async function listMyAssignments(userId: string) {
  const participations = await prisma.eventParticipant.findMany({
    where: { userId, event: { gameMode: 'SECRET_SANTA', status: { in: ['DRAW_COMPLETED', 'EXCHANGE_COMPLETED'] } } },
    include: {
      event: { include: { group: { select: { id: true, name: true } } } },
      givingAssignment: {
        include: {
          recipient: { select: { user: { select: { displayName: true, avatarUrl: true } } } },
          giftProgress: { select: { status: true, note: true, updatedAt: true } },
        },
      },
      receivingAssignment: { select: { id: true } }, // converted to a boolean below
    },
    orderBy: { event: { exchangeAt: 'asc' } },
  });

  return participations.map((p) => ({
    eventId: p.eventId,
    eventName: p.event.name,
    eventStatus: p.event.status,
    group: p.event.group,
    exchangeAt: p.event.exchangeAt,
    timezone: p.event.timezone,
    currency: p.event.currency,
    budgetMinCents: p.event.budgetMinCents,
    budgetMaxCents: p.event.budgetMaxCents,
    assigned: Boolean(p.givingAssignment),
    picked: Boolean(p.receivingAssignment),
    revealed: Boolean(p.givingAssignment?.revealedAt),
    // Only show the name after the user has done the reveal, so the dashboard doesn't spoil it.
    recipient: p.givingAssignment?.revealedAt ? p.givingAssignment.recipient.user : null,
    progress: p.givingAssignment ? (p.givingAssignment.giftProgress ?? { status: 'NOT_STARTED', note: null, updatedAt: null }) : null,
  }));
}

/** White Elephant turn order (public to all event participants and group members). */
export async function getWhiteElephantOrder(eventId: string, userId: string) {
  const { event } = await requireEventAccess(eventId, userId);
  if (event.gameMode !== 'WHITE_ELEPHANT') throw badRequest('WRONG_GAME_MODE', 'This event is not a White Elephant exchange.');
  const turns = await prisma.whiteElephantTurn.findMany({
    where: { eventId },
    include: { participant: { select: { userId: true, user: { select: { displayName: true, avatarUrl: true } } } } },
    orderBy: { position: 'asc' },
  });
  return turns.map((t) => ({
    position: t.position,
    displayName: t.participant.user.displayName,
    avatarUrl: t.participant.user.avatarUrl,
    isMe: t.participant.userId === userId,
  }));
}
