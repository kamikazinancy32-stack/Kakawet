/**
 * Invitations.
 *
 * Each invitation has:
 *  • a long secret TOKEN used in the link  /join/<token>   (impossible to guess)
 *  • a short CODE like "K7QM-X9P4" that can be read out loud or typed in
 *
 * Only SHA-256 hashes are stored. The plain link/code are returned ONCE when
 * the invitation is created. Invitations can expire, have a maximum number of
 * uses, and be revoked at any time.
 */
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { normalizeCode, randomCode, randomToken, sha256 } from '../utils/crypto.js';
import { AppError, badRequest } from '../utils/errors.js';
import { requireGroupAdmin } from './access.service.js';
import { audit } from './audit.service.js';
import { sendEmail } from './email.service.js';
import { notifyGroupAdmins } from './notification.service.js';

type InvitationRow = {
  revokedAt: Date | null;
  expiresAt: Date | null;
  maxUses: number | null;
  useCount: number;
};

function invitationState(inv: InvitationRow, now = new Date()) {
  if (inv.revokedAt) return 'REVOKED' as const;
  if (inv.expiresAt && inv.expiresAt <= now) return 'EXPIRED' as const;
  if (inv.maxUses !== null && inv.useCount >= inv.maxUses) return 'USED_UP' as const;
  return 'ACTIVE' as const;
}

const invalidInvitation = () =>
  new AppError(404, 'INVITATION_INVALID', 'This invitation is invalid, expired or has been revoked. Ask the group admin for a new one.');

export async function createInvitation(
  groupId: string,
  adminId: string,
  input: { label: string | null; email?: string | null; expiresInDays?: number | null; maxUses?: number | null },
) {
  const { group } = await requireGroupAdmin(groupId, adminId);
  if (group.status !== 'ACTIVE') throw badRequest('GROUP_ARCHIVED', 'This group is archived.');

  const token = randomToken();
  const code = randomCode();
  const invitation = await prisma.invitation.create({
    data: {
      groupId,
      createdById: adminId,
      tokenHash: sha256(token),
      codeHash: sha256(normalizeCode(code)),
      label: input.label,
      email: input.email ?? null,
      maxUses: input.maxUses ?? null,
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
    },
  });

  const link = `${env.FRONTEND_URL}/join/${token}`;
  if (input.email) {
    await sendEmail({
      to: input.email,
      subject: `You're invited to join "${group.name}" on Kakawet`,
      text: `You've been invited to join the group "${group.name}" on Kakawet, a gift exchange app.\n\nJoin here: ${link}\nOr enter the code: ${code}`,
    });
  }
  await audit({ actorId: adminId, action: 'INVITATION_CREATED', groupId, metadata: { invitationId: invitation.id } });

  // The ONLY time the plain token and code leave the server.
  return { invitation: toPublicInvitation(invitation), link, token, code };
}

function toPublicInvitation(inv: {
  id: string; label: string | null; email: string | null; expiresAt: Date | null; maxUses: number | null;
  useCount: number; revokedAt: Date | null; createdAt: Date;
}) {
  return {
    id: inv.id,
    label: inv.label,
    email: inv.email,
    expiresAt: inv.expiresAt,
    maxUses: inv.maxUses,
    useCount: inv.useCount,
    revokedAt: inv.revokedAt,
    createdAt: inv.createdAt,
    state: invitationState(inv),
  };
}

export async function listInvitations(groupId: string, adminId: string) {
  await requireGroupAdmin(groupId, adminId);
  const invitations = await prisma.invitation.findMany({ where: { groupId }, orderBy: { createdAt: 'desc' } });
  return invitations.map(toPublicInvitation);
}

export async function revokeInvitation(groupId: string, adminId: string, invitationId: string) {
  await requireGroupAdmin(groupId, adminId);
  const { count } = await prisma.invitation.updateMany({
    where: { id: invitationId, groupId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count) await audit({ actorId: adminId, action: 'INVITATION_REVOKED', groupId, metadata: { invitationId } });
}

async function findUsableInvitation(lookup: { token?: string; code?: string }) {
  const where = lookup.token
    ? { tokenHash: sha256(lookup.token) }
    : { codeHash: sha256(normalizeCode(lookup.code ?? '')) };
  const invitation = await prisma.invitation.findUnique({ where, include: { group: true } });
  if (!invitation || invitationState(invitation) !== 'ACTIVE' || invitation.group.status !== 'ACTIVE') {
    throw invalidInvitation();
  }
  return invitation;
}

/** Public preview so the join page can show "You're invited to The Kamikazi Family". */
export async function previewInvitation(lookup: { token?: string; code?: string }) {
  const invitation = await findUsableInvitation(lookup);
  const memberCount = await prisma.groupMember.count({ where: { groupId: invitation.groupId, status: 'ACTIVE' } });
  return {
    group: {
      id: invitation.groupId,
      name: invitation.group.name,
      description: invitation.group.description,
      memberCount,
      requireApproval: invitation.group.requireApproval,
    },
  };
}

export async function acceptInvitation(userId: string, lookup: { token?: string; code?: string }) {
  const invitation = await findUsableInvitation(lookup);
  const groupId = invitation.groupId;

  const existing = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (existing) return { groupId, status: existing.status, alreadyMember: true };

  const status = invitation.group.requireApproval ? 'PENDING' : 'ACTIVE';
  await prisma.$transaction(async (tx) => {
    // Atomically consume one use. The WHERE clause re-checks the limit inside the
    // database, so two people can't both take the "last" use at the same moment.
    const consumed = await tx.invitation.updateMany({
      where: {
        id: invitation.id,
        revokedAt: null,
        ...(invitation.maxUses !== null ? { useCount: { lt: invitation.maxUses } } : {}),
      },
      data: { useCount: { increment: 1 } },
    });
    if (consumed.count === 0) throw invalidInvitation();
    await tx.groupMember.create({ data: { groupId, userId, role: 'MEMBER', status } });
  });

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
  await notifyGroupAdmins(groupId, {
    type: status === 'PENDING' ? 'MEMBER_PENDING' : 'MEMBER_JOINED',
    title: status === 'PENDING' ? 'New join request' : 'New member',
    body:
      status === 'PENDING'
        ? `${user.displayName} wants to join ${invitation.group.name}. Review the request.`
        : `${user.displayName} joined ${invitation.group.name}.`,
    link: `/groups/${groupId}/members`,
  });
  await audit({ actorId: userId, action: 'INVITATION_ACCEPTED', groupId, metadata: { invitationId: invitation.id, status } });
  return { groupId, status, alreadyMember: false };
}
