/**
 * Gift-exchange events: creation, editing, publishing, cancelling, reading.
 */
import type { Event, EventStatus } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { badRequest } from '../utils/errors.js';
import { utcToZonedWallTime, zonedWallTimeToUtc } from '../utils/time.js';
import type { EventInput, EventUpdateInput } from '../validators/index.js';
import { lockEvent, requireEventAccess, requireEventAdmin, requireGroupAdmin, requireMembership } from './access.service.js';
import { audit } from './audit.service.js';
import { getDrawReadiness } from './draw.service.js';
import { evaluateClosedRegistration } from './lifecycle.service.js';
import { notifyUsers } from './notification.service.js';

const PRE_DRAW: EventStatus[] = ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'SCHEDULED'];

interface Timeline {
  registrationOpensAt: Date;
  registrationClosesAt: Date;
  drawAt: Date;
  exchangeAt: Date;
  wishlistDeadline: Date | null;
}

function validateTimeline(t: Timeline) {
  const fail = (message: string) => badRequest('INVALID_TIMELINE', message);
  if (!(t.registrationOpensAt < t.registrationClosesAt)) throw fail('Registration must open before it closes.');
  if (!(t.registrationClosesAt <= t.drawAt)) throw fail('The draw must happen after registration closes.');
  if (!(t.drawAt < t.exchangeAt)) throw fail('The gift exchange must happen after the draw.');
  if (t.wishlistDeadline && t.wishlistDeadline > t.exchangeAt) throw fail('The wishlist deadline must be before the gift exchange.');
}

function validateBudget(min: number | null | undefined, max: number | null | undefined) {
  if (min != null && max != null && min > max) {
    throw badRequest('INVALID_BUDGET', 'The minimum budget cannot be greater than the maximum budget.');
  }
}

function toUtc(input: { [K in keyof Timeline]?: string | null }, timezone: string) {
  const conv = (v: string | null | undefined) => (v ? zonedWallTimeToUtc(v, timezone) : v === null ? null : undefined);
  return {
    registrationOpensAt: conv(input.registrationOpensAt) ?? undefined,
    registrationClosesAt: conv(input.registrationClosesAt) ?? undefined,
    drawAt: conv(input.drawAt) ?? undefined,
    exchangeAt: conv(input.exchangeAt) ?? undefined,
    wishlistDeadline: conv(input.wishlistDeadline),
  };
}

/** What the API returns for an event. Includes wall-clock values for edit forms. */
export function serializeEvent(event: Event) {
  const wall = (d: Date | null) => (d ? utcToZonedWallTime(d, event.timezone) : null);
  return {
    id: event.id,
    groupId: event.groupId,
    name: event.name,
    description: event.description,
    gameMode: event.gameMode,
    status: event.status,
    timezone: event.timezone,
    registrationOpensAt: event.registrationOpensAt,
    registrationClosesAt: event.registrationClosesAt,
    drawAt: event.drawAt,
    exchangeAt: event.exchangeAt,
    wishlistDeadline: event.wishlistDeadline,
    wishlistLocksAt: event.wishlistDeadline ?? event.exchangeAt,
    currency: event.currency,
    budgetMinCents: event.budgetMinCents,
    budgetMaxCents: event.budgetMaxCents,
    wishlistRequired: event.wishlistRequired,
    autoEnrollMembers: event.autoEnrollMembers,
    drawBlockedReason: event.drawBlockedReason,
    publishedAt: event.publishedAt,
    drawCompletedAt: event.drawCompletedAt,
    cancelledAt: event.cancelledAt,
    createdAt: event.createdAt,
    wallTimes: {
      registrationOpensAt: wall(event.registrationOpensAt),
      registrationClosesAt: wall(event.registrationClosesAt),
      drawAt: wall(event.drawAt),
      exchangeAt: wall(event.exchangeAt),
      wishlistDeadline: wall(event.wishlistDeadline),
    },
  };
}

export async function createEvent(groupId: string, adminId: string, input: EventInput) {
  const { group } = await requireGroupAdmin(groupId, adminId);
  if (group.status !== 'ACTIVE') throw badRequest('GROUP_ARCHIVED', 'This group is archived.');

  const dates = toUtc(input, input.timezone) as Timeline;
  validateTimeline(dates);
  validateBudget(input.budgetMinCents, input.budgetMaxCents);
  const now = new Date();
  if (dates.registrationClosesAt <= now) throw badRequest('INVALID_TIMELINE', 'Registration must close in the future.');

  const event = await prisma.event.create({
    data: {
      groupId,
      createdById: adminId,
      name: input.name,
      description: input.description,
      gameMode: input.gameMode,
      timezone: input.timezone,
      currency: input.currency,
      budgetMinCents: input.budgetMinCents ?? null,
      budgetMaxCents: input.budgetMaxCents ?? null,
      wishlistRequired: input.wishlistRequired,
      autoEnrollMembers: input.autoEnrollMembers,
      ...dates,
    },
  });
  await audit({ actorId: adminId, action: 'EVENT_CREATED', groupId, eventId: event.id });
  return serializeEvent(event);
}

export async function updateEvent(eventId: string, adminId: string, input: EventUpdateInput) {
  const { event } = await requireEventAdmin(eventId, adminId);
  const now = new Date();

  if (event.status === 'CANCELLED' || event.status === 'EXCHANGE_COMPLETED') {
    throw badRequest('EVENT_LOCKED', 'This event can no longer be edited.');
  }
  if (input.gameMode && input.gameMode !== event.gameMode && event.status !== 'DRAFT') {
    throw badRequest('EVENT_LOCKED', 'The game mode can only be changed while the event is a draft.');
  }
  const drawn = event.status === 'DRAW_COMPLETED';
  const changesDrawTiming = input.registrationOpensAt || input.registrationClosesAt || input.drawAt;
  if (drawn && changesDrawTiming) {
    throw badRequest('EVENT_LOCKED', 'Registration and draw dates cannot change after the draw.');
  }

  const timezone = input.timezone ?? event.timezone;
  const converted = toUtc(input, timezone);
  const next: Timeline = {
    registrationOpensAt: converted.registrationOpensAt ?? event.registrationOpensAt,
    registrationClosesAt: converted.registrationClosesAt ?? event.registrationClosesAt,
    drawAt: converted.drawAt ?? event.drawAt,
    exchangeAt: converted.exchangeAt ?? event.exchangeAt,
    wishlistDeadline: converted.wishlistDeadline === undefined ? event.wishlistDeadline : converted.wishlistDeadline,
  };
  validateTimeline(next);
  validateBudget(
    input.budgetMinCents === undefined ? event.budgetMinCents : input.budgetMinCents,
    input.budgetMaxCents === undefined ? event.budgetMaxCents : input.budgetMaxCents,
  );
  if (input.drawAt && next.drawAt <= now) throw badRequest('INVALID_TIMELINE', 'The draw time must be in the future.');

  // Extending registration on a closed event re-opens it.
  let status: EventStatus = event.status;
  if ((status === 'REGISTRATION_CLOSED' || status === 'SCHEDULED') && next.registrationClosesAt > now) {
    status = 'REGISTRATION_OPEN';
  }

  const { gameMode, timezone: _tz, registrationOpensAt: _a, registrationClosesAt: _b, drawAt: _c, exchangeAt: _d, wishlistDeadline: _e, ...rest } = input;
  const updated = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const e = await tx.event.update({
      where: { id: eventId },
      data: { ...rest, ...(gameMode ? { gameMode } : {}), timezone, status, ...next },
    });
    // Keep the scheduled draw job in sync with the new draw time.
    if (input.drawAt) {
      await tx.drawJob.updateMany({
        where: { eventId, status: { in: ['PENDING', 'BLOCKED', 'FAILED'] } },
        data: { runAt: next.drawAt, status: 'PENDING', attempts: 0, lastError: null },
      });
    }
    return e;
  });

  if (updated.status === 'REGISTRATION_OPEN' && updated.registrationClosesAt <= now) {
    await evaluateClosedRegistration(eventId);
  } else if (updated.status === 'REGISTRATION_CLOSED' || updated.status === 'SCHEDULED') {
    await evaluateClosedRegistration(eventId);
  }
  await audit({ actorId: adminId, action: 'EVENT_UPDATED', groupId: event.groupId, eventId });
  return serializeEvent(await prisma.event.findUniqueOrThrow({ where: { id: eventId } }));
}

export async function publishEvent(eventId: string, adminId: string) {
  const { event, membership } = await requireEventAdmin(eventId, adminId);
  if (event.status !== 'DRAFT') throw badRequest('ALREADY_PUBLISHED', 'This event is already published.');
  if (membership.group.status !== 'ACTIVE') throw badRequest('GROUP_ARCHIVED', 'This group is archived.');
  const now = new Date();
  if (event.registrationClosesAt <= now || event.drawAt <= now) {
    throw badRequest('INVALID_TIMELINE', 'Registration closing and draw times must be in the future. Please update the dates.');
  }

  const members = await prisma.groupMember.findMany({
    where: { groupId: event.groupId, status: 'ACTIVE' },
    select: { userId: true },
  });

  await prisma.$transaction(async (tx) => {
    await tx.event.update({ where: { id: eventId }, data: { status: 'REGISTRATION_OPEN', publishedAt: now } });
    await tx.drawJob.create({ data: { eventId, runAt: event.drawAt } });
    if (event.autoEnrollMembers) {
      await tx.eventParticipant.createMany({
        data: members.map((m) => ({ eventId, userId: m.userId })),
        skipDuplicates: true,
      });
    }
  });

  await notifyUsers(
    members.map((m) => m.userId),
    {
      type: 'EVENT_PUBLISHED',
      title: `New gift exchange: ${event.name}`,
      body: event.autoEnrollMembers
        ? `You've been added to ${event.name}. Add your wishlist so your Secret gifter knows what you love!`
        : `${event.name} is open. Join before registration closes!`,
      link: `/events/${eventId}`,
    },
    { email: true },
  );
  await audit({ actorId: adminId, action: 'EVENT_PUBLISHED', groupId: event.groupId, eventId });
  return serializeEvent(await prisma.event.findUniqueOrThrow({ where: { id: eventId } }));
}

export async function cancelEvent(eventId: string, adminId: string) {
  const { event } = await requireEventAdmin(eventId, adminId);
  if (event.status === 'CANCELLED' || event.status === 'EXCHANGE_COMPLETED') {
    throw badRequest('EVENT_LOCKED', 'This event cannot be cancelled.');
  }
  await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    await tx.event.update({ where: { id: eventId }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    await tx.drawJob.deleteMany({ where: { eventId, status: { not: 'SUCCEEDED' } } });
  });
  if (event.status !== 'DRAFT') {
    const participants = await prisma.eventParticipant.findMany({ where: { eventId }, select: { userId: true } });
    await notifyUsers(participants.map((p) => p.userId), {
      type: 'EVENT_CANCELLED',
      title: `${event.name} was cancelled`,
      body: `The organiser cancelled ${event.name}.`,
      link: `/events/${eventId}`,
    });
  }
  await audit({ actorId: adminId, action: 'EVENT_CANCELLED', groupId: event.groupId, eventId });
}

export async function listGroupEvents(groupId: string, userId: string) {
  const membership = await requireMembership(groupId, userId);
  const isAdmin = membership.role === 'ADMIN';
  const events = await prisma.event.findMany({
    where: { groupId, ...(isAdmin ? {} : { status: { not: 'DRAFT' } }) },
    include: {
      _count: { select: { participants: true } },
      participants: { where: { userId }, select: { id: true } },
    },
    orderBy: { exchangeAt: 'asc' },
  });
  return events.map((e) => ({
    ...serializeEvent(e),
    participantCount: e._count.participants,
    isParticipant: e.participants.length > 0,
  }));
}

export async function getEventDetail(eventId: string, userId: string) {
  const { event, membership, isAdmin } = await requireEventAccess(eventId, userId);
  const participant = await prisma.eventParticipant.findUnique({
    where: { eventId_userId: { eventId, userId } },
    include: { wishlist: { include: { _count: { select: { items: true } } } } },
  });
  const now = new Date();
  const registrationWindowOpen =
    event.status === 'REGISTRATION_OPEN' && event.registrationOpensAt <= now && now < event.registrationClosesAt;

  return {
    event: serializeEvent(event),
    group: { id: membership.group.id, name: membership.group.name, status: membership.group.status },
    isAdmin,
    isParticipant: Boolean(participant),
    myWishlistItemCount: participant?.wishlist?._count.items ?? 0,
    canJoin: registrationWindowOpen && !participant && membership.group.status === 'ACTIVE',
    canLeave: registrationWindowOpen && Boolean(participant),
    registrationWindowOpen,
    draw: await getDrawReadiness(eventId),
    serverTime: now,
  };
}
