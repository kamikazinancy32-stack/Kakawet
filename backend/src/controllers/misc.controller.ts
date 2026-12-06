import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import * as admin from '../services/admin.service.js';
import { listMyAssignments } from '../services/assignment.service.js';
import { getDashboard } from '../services/dashboard.service.js';
import * as invitations from '../services/invitation.service.js';
import * as notifications from '../services/notification.service.js';
import { createUploadSignature, uploadsEnabled } from '../services/upload.service.js';
import { adminUserQuerySchema, idParam, invitationLookupSchema } from '../validators/index.js';

// Dashboard & personal lists
export async function dashboard(req: Request, res: Response) {
  res.json(await getDashboard(currentUser(req).id));
}
export async function myAssignments(req: Request, res: Response) {
  res.json({ assignments: await listMyAssignments(currentUser(req).id) });
}

// Invitations (public preview + accept)
export async function previewInvitation(req: Request, res: Response) {
  const lookup = invitationLookupSchema.parse(req.query);
  res.json(await invitations.previewInvitation(lookup));
}
export async function acceptInvitation(req: Request, res: Response) {
  const lookup = invitationLookupSchema.parse(req.body);
  res.json(await invitations.acceptInvitation(currentUser(req).id, lookup));
}

// Notifications
export async function listNotifications(req: Request, res: Response) {
  res.json(await notifications.listNotifications(currentUser(req).id));
}
export async function readNotification(req: Request, res: Response) {
  await notifications.markRead(currentUser(req).id, idParam.parse(req.params.notificationId));
  res.status(204).end();
}
export async function readAllNotifications(req: Request, res: Response) {
  await notifications.markAllRead(currentUser(req).id);
  res.status(204).end();
}

// Uploads
export async function uploadConfig(_req: Request, res: Response) {
  res.json({ enabled: uploadsEnabled() });
}
export async function uploadSignature(_req: Request, res: Response) {
  res.json(createUploadSignature());
}

// Platform admin
export async function adminStats(_req: Request, res: Response) {
  res.json(await admin.getStats());
}
export async function adminUsers(req: Request, res: Response) {
  const { q, page } = adminUserQuerySchema.parse(req.query);
  res.json(await admin.listUsers(q, page));
}
export async function adminGroups(req: Request, res: Response) {
  const { page } = adminUserQuerySchema.parse(req.query);
  res.json(await admin.listGroups(page));
}
export async function adminSuspend(req: Request, res: Response) {
  await admin.setUserSuspended(currentUser(req).id, idParam.parse(req.params.userId), true);
  res.status(204).end();
}
export async function adminUnsuspend(req: Request, res: Response) {
  await admin.setUserSuspended(currentUser(req).id, idParam.parse(req.params.userId), false);
  res.status(204).end();
}
