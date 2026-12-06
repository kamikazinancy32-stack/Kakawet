/**
 * In-app notifications (+ optional email copy).
 */
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { sendEmail } from './email.service.js';

export interface NotificationInput {
  type: string;
  title: string;
  body: string;
  link?: string;
}

export async function notifyUsers(userIds: string[], input: NotificationInput, options: { email?: boolean } = {}) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;

  await prisma.notification.createMany({ data: unique.map((userId) => ({ userId, ...input })) });

  if (options.email) {
    const recipients = await prisma.user.findMany({
      where: { id: { in: unique }, email: { not: null }, emailNotifications: true, status: 'ACTIVE' },
      select: { email: true },
    });
    const link = input.link ? `\n\nOpen Kakawet: ${env.FRONTEND_URL}${input.link}` : '';
    await Promise.all(
      recipients.map((r) => sendEmail({ to: r.email!, subject: input.title, text: `${input.body}${link}` })),
    );
  }
}

export async function notifyGroupAdmins(groupId: string, input: NotificationInput, options?: { email?: boolean }) {
  const admins = await prisma.groupMember.findMany({
    where: { groupId, role: 'ADMIN', status: 'ACTIVE' },
    select: { userId: true },
  });
  await notifyUsers(admins.map((a) => a.userId), input, options);
}

export async function listNotifications(userId: string) {
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unreadCount };
}

export async function markRead(userId: string, notificationId: string) {
  // `userId` in the WHERE clause: you can only mark YOUR notifications.
  const { count } = await prisma.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (count === 0) {
    const exists = await prisma.notification.count({ where: { id: notificationId, userId } });
    if (!exists) throw notFound('Notification');
  }
}

export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}
