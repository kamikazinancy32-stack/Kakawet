/**
 * The API's URL map. Read this file to see every endpoint at a glance.
 * All routes are mounted under /api (see app.ts).
 *
 * Note what is MISSING on purpose: there is no route that lists an event's
 * assignments. Only "/events/:eventId/my-assignment" exists.
 */
import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import * as events from '../controllers/event.controller.js';
import * as groups from '../controllers/group.controller.js';
import * as misc from '../controllers/misc.controller.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireAuthAllowingSetup, requirePlatformAdmin } from '../middleware/auth.js';
import { authLimiter, invitationLimiter } from '../middleware/rate-limit.js';

export const apiRouter = Router();

apiRouter.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  } catch (err) {
    logger.error({ err }, 'Health check failed');
    res.status(503).json({ status: 'unavailable' });
  }
});

// ─── Auth & account ──────────────────────────────────────────────────────────
apiRouter.post('/auth/register', authLimiter, auth.register);
apiRouter.post('/auth/login', authLimiter, auth.login);
apiRouter.post('/auth/logout', auth.logout);
apiRouter.get('/auth/me', requireAuthAllowingSetup, auth.me);
apiRouter.post('/auth/set-password', requireAuthAllowingSetup, auth.setInitialPassword);

apiRouter.patch('/users/me', requireAuth, auth.updateProfile);
apiRouter.post('/users/me/password', requireAuth, authLimiter, auth.changePassword);
apiRouter.post('/users/me/sign-out-others', requireAuth, auth.signOutOthers);

apiRouter.get('/dashboard', requireAuth, misc.dashboard);
apiRouter.get('/me/assignments', requireAuth, misc.myAssignments);

// ─── Notifications ───────────────────────────────────────────────────────────
apiRouter.get('/notifications', requireAuth, misc.listNotifications);
apiRouter.post('/notifications/read-all', requireAuth, misc.readAllNotifications);
apiRouter.post('/notifications/:notificationId/read', requireAuth, misc.readNotification);

// ─── Invitations (preview is public so the join page can show the group name) ─
apiRouter.get('/invitations/preview', invitationLimiter, misc.previewInvitation);
apiRouter.post('/invitations/accept', requireAuth, invitationLimiter, misc.acceptInvitation);

// ─── Groups ──────────────────────────────────────────────────────────────────
apiRouter.get('/groups', requireAuth, groups.list);
apiRouter.post('/groups', requireAuth, groups.create);
apiRouter.get('/groups/:groupId', requireAuth, groups.get);
apiRouter.patch('/groups/:groupId', requireAuth, groups.update);
apiRouter.post('/groups/:groupId/archive', requireAuth, groups.archive);
apiRouter.post('/groups/:groupId/reopen', requireAuth, groups.reopen);
apiRouter.post('/groups/:groupId/leave', requireAuth, groups.leave);

apiRouter.get('/groups/:groupId/members', requireAuth, groups.members);
apiRouter.post('/groups/:groupId/members/:membershipId/approve', requireAuth, groups.approveMember);
apiRouter.patch('/groups/:groupId/members/:membershipId', requireAuth, groups.changeRole);
apiRouter.delete('/groups/:groupId/members/:membershipId', requireAuth, groups.removeMember);

apiRouter.post('/groups/:groupId/managed-profiles', requireAuth, groups.createManagedProfile);
apiRouter.post('/groups/:groupId/managed-profiles/:userId/reset-code', requireAuth, groups.resetManagedProfileCode);

apiRouter.get('/groups/:groupId/invitations', requireAuth, groups.listInvitations);
apiRouter.post('/groups/:groupId/invitations', requireAuth, groups.createInvitation);
apiRouter.delete('/groups/:groupId/invitations/:invitationId', requireAuth, groups.revokeInvitation);

apiRouter.get('/groups/:groupId/events', requireAuth, groups.listEvents);
apiRouter.post('/groups/:groupId/events', requireAuth, groups.createEvent);

// ─── Events ──────────────────────────────────────────────────────────────────
apiRouter.get('/events/:eventId', requireAuth, events.get);
apiRouter.patch('/events/:eventId', requireAuth, events.update);
apiRouter.post('/events/:eventId/publish', requireAuth, events.publish);
apiRouter.post('/events/:eventId/cancel', requireAuth, events.cancel);

apiRouter.get('/events/:eventId/participants', requireAuth, events.listParticipants);
apiRouter.post('/events/:eventId/join', requireAuth, events.join);
apiRouter.post('/events/:eventId/leave', requireAuth, events.leave);
apiRouter.post('/events/:eventId/participants', requireAuth, events.addParticipant);
apiRouter.delete('/events/:eventId/participants/:participantId', requireAuth, events.removeParticipant);

apiRouter.get('/events/:eventId/my-assignment', requireAuth, events.myAssignment);
apiRouter.post('/events/:eventId/my-assignment/reveal', requireAuth, events.reveal);
apiRouter.get('/events/:eventId/my-assignment/wishlist', requireAuth, events.recipientWishlist);
apiRouter.put('/events/:eventId/my-assignment/progress', requireAuth, events.updateProgress);
apiRouter.get('/events/:eventId/turn-order', requireAuth, events.whiteElephantOrder);

apiRouter.get('/events/:eventId/wishlist', requireAuth, events.myWishlist);
apiRouter.post('/events/:eventId/wishlist/items', requireAuth, events.addWishlistItem);
apiRouter.patch('/events/:eventId/wishlist/items/:itemId', requireAuth, events.updateWishlistItem);
apiRouter.delete('/events/:eventId/wishlist/items/:itemId', requireAuth, events.deleteWishlistItem);
apiRouter.put('/events/:eventId/wishlist/order', requireAuth, events.reorderWishlist);

// ─── Uploads ─────────────────────────────────────────────────────────────────
apiRouter.get('/uploads/config', requireAuth, misc.uploadConfig);
apiRouter.post('/uploads/signature', requireAuth, misc.uploadSignature);

// ─── Platform administration ─────────────────────────────────────────────────
apiRouter.get('/admin/stats', requirePlatformAdmin, misc.adminStats);
apiRouter.get('/admin/users', requirePlatformAdmin, misc.adminUsers);
apiRouter.get('/admin/groups', requirePlatformAdmin, misc.adminGroups);
apiRouter.post('/admin/users/:userId/suspend', requirePlatformAdmin, misc.adminSuspend);
apiRouter.post('/admin/users/:userId/unsuspend', requirePlatformAdmin, misc.adminUnsuspend);
