/**
 * Event participation: joining, leaving, and organiser adjustments.
 *
 * Relationship: User ──< EventParticipant >── Event
 * The participant row is what assignments, wishlists and turn orders point to.
 */
import type { EventStatus } from '../generated/prisma/enums.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { lockEvent, requireEventAccess, requireEventAdmin } from './access.service.js';
import { audit } from './audit.service.js';
import { recomputeAfterParticipantChange } from './lifecycle.service.js';
import { notifyUsers } from './notification.service.js';

const ADJUSTABLE: EventStatus[] = ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'SCHEDULED'];

function assertRegistrationWindow(event: { status: EventStatus; registrationOpensAt: Date; registrationClosesAt: Date }) {
  const now = new Date();
  if (event.status !== 'REGISTRATION_OPEN') throw badRequest('REGISTRATION_CLOSED', 'Registration for this event is not open.');
  if (now < event.registrationOpensAt) throw badRequest('REGISTRATION_NOT_STARTED', 'Registration has not opened yet.');
  if (now >= event.registrationClosesAt) throw badRequest('REGISTRATION_CLOSED', 'Registration for this event has closed.');
}

export async function joinEvent(eventId: string, userId: string) {
  const participant = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { event, membership } = await requireEventAccess(eventId, userId, tx);
    if (membership.group.status !== 'ACTIVE') throw badRequest('GROUP_ARCHIVED', 'This group is archived.');
    assertRegistrationWindow(event);
    const existing = await tx.eventParticipant.findUnique({ where: { eventId_userId: { eventId, userId } } });
    if (existing) throw conflict('ALREADY_JOINED', 'You have already joined this event.');
    return tx.eventParticipant.create({ data: { eventId, userId, wishlist: { create: {} } } });
  });
  return { participantId: participant.id };
}

export async function leaveEvent(eventId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { event } = await requireEventAccess(eventId, userId, tx);
    assertRegistrationWindow(event);
    const { count } = await tx.eventParticipant.deleteMany({ where: { eventId, userId } });
    if (count === 0) throw notFound('Participation');
  });
}

/** Organiser adds a group member (e.g. to fix an odd participant count after registration closed). */
export async function addParticipant(eventId: string, adminId: string, targetUserId: string) {
  const event = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { event } = await requireEventAdmin(eventId, adminId, tx);
    if (!ADJUSTABLE.includes(event.status)) throw badRequest('EVENT_LOCKED', 'Participants can only be changed before the draw.');
    const member = await tx.groupMember.findUnique({ where: { groupId_userId: { groupId: event.groupId, userId: targetUserId } } });
    if (!member || member.status !== 'ACTIVE') throw badRequest('NOT_A_MEMBER', 'Only active group members can be added.');
    const existing = await tx.eventParticipant.findUnique({ where: { eventId_userId: { eventId, userId: targetUserId } } });
    if (existing) throw conflict('ALREADY_JOINED', 'This person is already participating.');
    await tx.eventParticipant.create({ data: { eventId, userId: targetUserId, wishlist: { create: {} } } });
    return event;
  });
  await recomputeAfterParticipantChange(eventId);
  await notifyUsers([targetUserId], {
    type: 'ADDED_TO_EVENT',
    title: `You've been added to ${event.name}`,
    body: 'An organiser added you to this gift exchange. Add a wishlist so your gifter has ideas!',
    link: `/events/${eventId}`,
  });
  await audit({ actorId: adminId, action: 'PARTICIPANT_ADDED', groupId: event.groupId, eventId, metadata: { userId: targetUserId } });
}

export async function removeParticipant(eventId: string, adminId: string, participantId: string) {
  const event = await prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { event } = await requireEventAdmin(eventId, adminId, tx);
    if (!ADJUSTABLE.includes(event.status)) throw badRequest('EVENT_LOCKED', 'Participants can only be changed before the draw.');
    const { count } = await tx.eventParticipant.deleteMany({ where: { id: participantId, eventId } });
    if (count === 0) throw notFound('Participant');
    return event;
  });
  await recomputeAfterParticipantChange(eventId);
  await audit({ actorId: adminId, action: 'PARTICIPANT_REMOVED', groupId: event.groupId, eventId, metadata: { participantId } });
}

/** Who is taking part. Shows names and whether each person has a wishlist - never assignments. */
export async function listParticipants(eventId: string, userId: string) {
  await requireEventAccess(eventId, userId);
  const participants = await prisma.eventParticipant.findMany({
    where: { eventId },
    include: {
      user: { select: { id: true, displayName: true, avatarUrl: true, accountType: true } },
      wishlist: { select: { _count: { select: { items: true } } } },
    },
    orderBy: { joinedAt: 'asc' },
  });
  return participants.map((p) => ({
    participantId: p.id,
    userId: p.user.id,
    displayName: p.user.displayName,
    avatarUrl: p.user.avatarUrl,
    isManaged: p.user.accountType === 'MANAGED',
    hasWishlist: (p.wishlist?._count.items ?? 0) > 0,
    joinedAt: p.joinedAt,
    isMe: p.user.id === userId,
  }));
}
