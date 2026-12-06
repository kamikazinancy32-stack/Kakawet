/**
 * The personal dashboard: one request that gathers what the home screen needs.
 */
import { prisma } from '../lib/prisma.js';
import { listMyAssignments } from './assignment.service.js';
import { serializeEvent } from './event.service.js';
import { listMyGroups } from './group.service.js';

export async function getDashboard(userId: string) {
  const groups = await listMyGroups(userId);
  const activeGroupIds = groups.filter((g) => g.membershipStatus === 'ACTIVE').map((g) => g.id);

  const events = await prisma.event.findMany({
    where: {
      groupId: { in: activeGroupIds },
      status: { in: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'SCHEDULED', 'DRAW_COMPLETED'] },
    },
    include: {
      group: { select: { name: true } },
      participants: { where: { userId }, select: { id: true } },
      _count: { select: { participants: true } },
    },
    orderBy: { exchangeAt: 'asc' },
    take: 20,
  });

  const [assignments, unreadNotifications] = await Promise.all([
    listMyAssignments(userId),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);

  return {
    groups,
    upcomingEvents: events.map((e) => ({
      ...serializeEvent(e),
      groupName: e.group.name,
      participantCount: e._count.participants,
      isParticipant: e.participants.length > 0,
    })),
    assignments: assignments.filter((a) => a.eventStatus === 'DRAW_COMPLETED'),
    unreadNotifications,
  };
}
