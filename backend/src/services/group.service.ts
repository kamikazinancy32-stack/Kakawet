/**
 * Groups and their members.
 *
 * Relationship reminder:
 *   User ──< GroupMember >── Group
 * A user can be in many groups and a group has many users. The GroupMember row
 * ("membership") also stores the ROLE (ADMIN/MEMBER) the user has in THAT group,
 * so you can be an admin of your family and a plain member of your office group.
 */
import { prisma } from '../lib/prisma.js';
import { randomCode, randomToken } from '../utils/crypto.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { requireGroupAdmin, requireMembership } from './access.service.js';
import { audit } from './audit.service.js';
import { hashPassword } from './auth.service.js';
import { recomputeAfterParticipantChange } from './lifecycle.service.js';
import { notifyUsers } from './notification.service.js';

const memberUserSelect = {
  id: true,
  displayName: true,
  avatarUrl: true,
  accountType: true,
  mustSetPassword: true,
} as const;

function assertGroupActive(group: { status: string }) {
  if (group.status !== 'ACTIVE') throw badRequest('GROUP_ARCHIVED', 'This group is archived. Reopen it to make changes.');
}

export async function createGroup(userId: string, input: { name: string; description: string | null; requireApproval: boolean }) {
  const group = await prisma.$transaction(async (tx) => {
    const g = await tx.group.create({ data: { ...input, createdById: userId } });
    // The creator automatically becomes the group's first administrator.
    await tx.groupMember.create({ data: { groupId: g.id, userId, role: 'ADMIN', status: 'ACTIVE' } });
    return g;
  });
  await audit({ actorId: userId, action: 'GROUP_CREATED', groupId: group.id });
  return group;
}

export async function listMyGroups(userId: string) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId },
    include: {
      group: {
        include: {
          _count: { select: { members: { where: { status: 'ACTIVE' } } } },
          events: {
            where: { status: { in: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'SCHEDULED', 'DRAW_COMPLETED'] } },
            select: { id: true },
          },
        },
      },
    },
    orderBy: { joinedAt: 'desc' },
  });
  return memberships.map((m) => ({
    id: m.group.id,
    name: m.group.name,
    description: m.group.description,
    status: m.group.status,
    myRole: m.role,
    membershipStatus: m.status,
    memberCount: m.group._count.members,
    activeEventCount: m.group.events.length,
    createdAt: m.group.createdAt,
  }));
}

export async function getGroup(groupId: string, userId: string) {
  const membership = await requireMembership(groupId, userId);
  const memberCount = await prisma.groupMember.count({ where: { groupId, status: 'ACTIVE' } });
  const pendingCount =
    membership.role === 'ADMIN' ? await prisma.groupMember.count({ where: { groupId, status: 'PENDING' } }) : 0;
  const { group } = membership;
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    status: group.status,
    requireApproval: group.requireApproval,
    createdAt: group.createdAt,
    archivedAt: group.archivedAt,
    myRole: membership.role,
    memberCount,
    pendingCount,
  };
}

export async function updateGroup(
  groupId: string,
  userId: string,
  data: { name?: string; description?: string | null; requireApproval?: boolean },
) {
  const { group } = await requireGroupAdmin(groupId, userId);
  assertGroupActive(group);
  await prisma.group.update({ where: { id: groupId }, data });
  return getGroup(groupId, userId);
}

export async function setArchived(groupId: string, userId: string, archived: boolean) {
  await requireGroupAdmin(groupId, userId);
  await prisma.group.update({
    where: { id: groupId },
    data: archived ? { status: 'ARCHIVED', archivedAt: new Date() } : { status: 'ACTIVE', archivedAt: null },
  });
  await audit({ actorId: userId, action: archived ? 'GROUP_ARCHIVED' : 'GROUP_REOPENED', groupId });
  return getGroup(groupId, userId);
}

// ─── Members ─────────────────────────────────────────────────────────────────

export async function listMembers(groupId: string, userId: string) {
  const membership = await requireMembership(groupId, userId);
  const isAdmin = membership.role === 'ADMIN';
  const members = await prisma.groupMember.findMany({
    // Only admins can see people waiting for approval.
    where: { groupId, ...(isAdmin ? {} : { status: 'ACTIVE' }) },
    include: { user: { select: { ...memberUserSelect, managedProfile: { select: { managerId: true } } } } },
    orderBy: [{ status: 'asc' }, { role: 'asc' }, { joinedAt: 'asc' }],
  });
  return members.map((m) => ({
    membershipId: m.id,
    userId: m.user.id,
    displayName: m.user.displayName,
    avatarUrl: m.user.avatarUrl,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt,
    isManaged: m.user.accountType === 'MANAGED',
    // Admin-only detail: whether a managed profile has completed its first sign-in.
    awaitingFirstSignIn: isAdmin && m.user.accountType === 'MANAGED' ? m.user.mustSetPassword : undefined,
    isMe: m.user.id === userId,
  }));
}

async function getMembershipInGroup(groupId: string, membershipId: string) {
  const target = await prisma.groupMember.findUnique({ where: { id: membershipId } });
  if (!target || target.groupId !== groupId) throw notFound('Member');
  return target;
}

export async function approveMember(groupId: string, adminId: string, membershipId: string) {
  const { group } = await requireGroupAdmin(groupId, adminId);
  assertGroupActive(group);
  const target = await getMembershipInGroup(groupId, membershipId);
  if (target.status === 'ACTIVE') return;
  await prisma.groupMember.update({ where: { id: membershipId }, data: { status: 'ACTIVE' } });
  await notifyUsers([target.userId], {
    type: 'MEMBERSHIP_APPROVED',
    title: `Welcome to ${group.name}!`,
    body: `An administrator approved your request to join ${group.name}.`,
    link: `/groups/${groupId}`,
  });
  await audit({ actorId: adminId, action: 'MEMBER_APPROVED', groupId, metadata: { userId: target.userId } });
}

export async function changeRole(groupId: string, adminId: string, membershipId: string, role: 'ADMIN' | 'MEMBER') {
  await requireGroupAdmin(groupId, adminId);
  const target = await getMembershipInGroup(groupId, membershipId);
  if (target.status !== 'ACTIVE') throw badRequest('MEMBER_NOT_ACTIVE', 'Approve this member first.');
  if (role === 'MEMBER' && target.role === 'ADMIN') await assertNotLastAdmin(groupId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: target.userId }, select: { accountType: true } });
  if (role === 'ADMIN' && user.accountType === 'MANAGED') {
    throw badRequest('MANAGED_CANNOT_BE_ADMIN', 'Managed profiles cannot be group administrators.');
  }
  await prisma.groupMember.update({ where: { id: membershipId }, data: { role } });
  await audit({ actorId: adminId, action: 'MEMBER_ROLE_CHANGED', groupId, metadata: { userId: target.userId, role } });
}

async function assertNotLastAdmin(groupId: string) {
  const admins = await prisma.groupMember.count({ where: { groupId, role: 'ADMIN', status: 'ACTIVE' } });
  if (admins <= 1) {
    throw badRequest('LAST_ADMIN', 'A group needs at least one administrator. Make someone else an admin first.');
  }
}

/**
 * Removes a member from the group and from events that have NOT been drawn yet.
 * Events that were already drawn keep their participant rows so nobody's
 * assignment disappears unexpectedly.
 */
async function removeMembership(groupId: string, userId: string) {
  const undrawn = await prisma.eventParticipant.findMany({
    where: {
      userId,
      event: { groupId, status: { in: ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'SCHEDULED'] } },
    },
    select: { id: true, eventId: true },
  });
  await prisma.$transaction([
    prisma.eventParticipant.deleteMany({ where: { id: { in: undrawn.map((p) => p.id) } } }),
    prisma.groupMember.delete({ where: { groupId_userId: { groupId, userId } } }),
  ]);
  for (const p of undrawn) await recomputeAfterParticipantChange(p.eventId);
}

export async function removeMember(groupId: string, adminId: string, membershipId: string) {
  await requireGroupAdmin(groupId, adminId);
  const target = await getMembershipInGroup(groupId, membershipId);
  if (target.userId === adminId) throw badRequest('USE_LEAVE', 'Use "Leave group" to remove yourself.');
  if (target.role === 'ADMIN') await assertNotLastAdmin(groupId);
  await removeMembership(groupId, target.userId);
  await audit({ actorId: adminId, action: 'MEMBER_REMOVED', groupId, metadata: { userId: target.userId } });
}

export async function leaveGroup(groupId: string, userId: string) {
  const membership = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (!membership) throw notFound('Group');
  if (membership.role === 'ADMIN') await assertNotLastAdmin(groupId);
  await removeMembership(groupId, userId);
  await audit({ actorId: userId, action: 'MEMBER_LEFT', groupId });
}

// ─── Managed profiles ────────────────────────────────────────────────────────

function slugify(name: string) {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  return base || 'member';
}

/**
 * Creates a profile for someone without an email (e.g. a child).
 * Returns a username + ONE-TIME access code that the admin hands over.
 * On first sign-in the profile must choose its own private password, after
 * which the access code stops working - so the admin cannot later sign in as
 * the child to peek at their secret assignment.
 */
export async function createManagedProfile(groupId: string, adminId: string, displayName: string) {
  const { group } = await requireGroupAdmin(groupId, adminId);
  assertGroupActive(group);

  const accessCode = randomCode(3, 4);
  const passwordHash = await hashPassword(accessCode);

  for (let attempt = 0; attempt < 5; attempt++) {
    const username = `${slugify(displayName)}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4).padEnd(4, '0')}`;
    try {
      const user = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: { username, displayName, passwordHash, accountType: 'MANAGED', mustSetPassword: true, emailNotifications: false },
        });
        await tx.managedProfile.create({ data: { userId: u.id, managerId: adminId, groupId } });
        await tx.groupMember.create({ data: { groupId, userId: u.id, role: 'MEMBER', status: 'ACTIVE' } });
        return u;
      });
      await audit({ actorId: adminId, action: 'MANAGED_PROFILE_CREATED', groupId, metadata: { userId: user.id } });
      return { userId: user.id, displayName, username, accessCode };
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') continue; // username collision - try another
      throw err;
    }
  }
  throw conflict('USERNAME_GENERATION_FAILED', 'Could not generate a unique username. Please try again.');
}

/** Issues a new one-time code (e.g. the child forgot their password) and signs the profile out everywhere. */
export async function resetManagedProfileCode(groupId: string, adminId: string, userId: string) {
  await requireGroupAdmin(groupId, adminId);
  const profile = await prisma.managedProfile.findUnique({ where: { userId }, include: { user: true } });
  if (!profile || profile.groupId !== groupId) throw notFound('Managed profile');
  if (profile.user.accountType !== 'MANAGED') throw forbidden();

  const accessCode = randomCode(3, 4);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(accessCode), mustSetPassword: true } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);
  await audit({ actorId: adminId, action: 'MANAGED_PROFILE_CODE_RESET', groupId, metadata: { userId } });
  return { userId, username: profile.user.username!, displayName: profile.user.displayName, accessCode };
}
