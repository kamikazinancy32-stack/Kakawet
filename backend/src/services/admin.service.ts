/**
 * PLATFORM administration (Kakawet staff) - separate from GROUP administration.
 *
 * Platform admins can see aggregate statistics, find users and suspend abusive
 * accounts. They intentionally have NO access to assignments, wishlists or
 * gift progress: being a platform admin is not a backdoor into anyone's secrets.
 */
import { prisma } from '../lib/prisma.js';
import { badRequest, notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';

const PAGE_SIZE = 25;

export async function getStats() {
  const [users, groups, events, drawsCompleted, failedJobs] = await Promise.all([
    prisma.user.count(),
    prisma.group.count(),
    prisma.event.count(),
    prisma.event.count({ where: { status: { in: ['DRAW_COMPLETED', 'EXCHANGE_COMPLETED'] } } }),
    prisma.drawJob.count({ where: { status: 'FAILED' } }),
  ]);
  return { users, groups, events, drawsCompleted, failedJobs };
}

export async function listUsers(q: string | undefined, page: number) {
  const where = q
    ? {
        OR: [
          { email: { contains: q, mode: 'insensitive' as const } },
          { displayName: { contains: q, mode: 'insensitive' as const } },
          { username: { contains: q, mode: 'insensitive' as const } },
        ],
      }
    : {};
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: {
        id: true, email: true, username: true, displayName: true, accountType: true,
        platformRole: true, status: true, createdAt: true,
        _count: { select: { memberships: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, page, pageSize: PAGE_SIZE, users };
}

export async function setUserSuspended(adminId: string, userId: string, suspended: boolean) {
  if (adminId === userId) throw badRequest('CANNOT_SUSPEND_SELF', 'You cannot suspend your own account.');
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('User');
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { status: suspended ? 'SUSPENDED' : 'ACTIVE' } }),
    ...(suspended ? [prisma.session.deleteMany({ where: { userId } })] : []),
  ]);
  await audit({ actorId: adminId, action: suspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED', metadata: { userId } });
}

export async function listGroups(page: number) {
  const [total, groups] = await Promise.all([
    prisma.group.count(),
    prisma.group.findMany({
      select: {
        id: true, name: true, status: true, createdAt: true,
        _count: { select: { members: true, events: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, page, pageSize: PAGE_SIZE, groups };
}
