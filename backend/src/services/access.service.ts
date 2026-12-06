/**
 * AUTHORIZATION helpers - the single place that answers
 * "is this user allowed to see / change this group or event?".
 *
 * Group isolation: every group- or event-scoped service calls one of these
 * first. If you are not an ACTIVE member of the group, the group and its events
 * simply "do not exist" for you (404), so private groups can't be probed.
 */
import { prisma, type Db } from '../lib/prisma.js';
import { forbidden, notFound } from '../utils/errors.js';

export async function requireMembership(groupId: string, userId: string, db: Db = prisma) {
  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
    include: { group: true },
  });
  if (!membership || membership.status !== 'ACTIVE') throw notFound('Group');
  return membership;
}

export async function requireGroupAdmin(groupId: string, userId: string, db: Db = prisma) {
  const membership = await requireMembership(groupId, userId, db);
  if (membership.role !== 'ADMIN') throw forbidden('Only group administrators can do that.');
  return membership;
}

/** Loads an event the user may see. Draft events are visible to group admins only. */
export async function requireEventAccess(eventId: string, userId: string, db: Db = prisma) {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw notFound('Event');
  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId: event.groupId, userId } },
    include: { group: true },
  });
  if (!membership || membership.status !== 'ACTIVE') throw notFound('Event');
  if (event.status === 'DRAFT' && membership.role !== 'ADMIN') throw notFound('Event');
  return { event, membership, isAdmin: membership.role === 'ADMIN' };
}

export async function requireEventAdmin(eventId: string, userId: string, db: Db = prisma) {
  const access = await requireEventAccess(eventId, userId, db);
  if (!access.isAdmin) throw forbidden('Only group administrators can manage this event.');
  return access;
}

/** The caller's participant record in an event, or a clear error if they haven't joined. */
export async function requireParticipant(eventId: string, userId: string, db: Db = prisma) {
  const access = await requireEventAccess(eventId, userId, db);
  const participant = await db.eventParticipant.findUnique({
    where: { eventId_userId: { eventId, userId } },
  });
  if (!participant) throw forbidden('You are not a participant in this event.');
  return { ...access, participant };
}

/** Locks the event row until the transaction ends, so a draw and a participant change can't interleave. */
export async function lockEvent(tx: Db, eventId: string) {
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId}::uuid FOR UPDATE`;
}
