import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import * as assignments from '../services/assignment.service.js';
import * as events from '../services/event.service.js';
import * as participants from '../services/participant.service.js';
import * as wishlists from '../services/wishlist.service.js';
import {
  addParticipantSchema,
  giftProgressSchema,
  idParam,
  reorderSchema,
  updateEventSchema,
  updateWishlistItemSchema,
  wishlistItemSchema,
} from '../validators/index.js';

const eventId = (req: Request) => idParam.parse(req.params.eventId);
const me = (req: Request) => currentUser(req).id;

// Event management
export async function get(req: Request, res: Response) {
  res.json(await events.getEventDetail(eventId(req), me(req)));
}
export async function update(req: Request, res: Response) {
  const input = updateEventSchema.parse(req.body);
  res.json({ event: await events.updateEvent(eventId(req), me(req), input) });
}
export async function publish(req: Request, res: Response) {
  res.json({ event: await events.publishEvent(eventId(req), me(req)) });
}
export async function cancel(req: Request, res: Response) {
  await events.cancelEvent(eventId(req), me(req));
  res.status(204).end();
}

// Participation
export async function listParticipants(req: Request, res: Response) {
  res.json({ participants: await participants.listParticipants(eventId(req), me(req)) });
}
export async function join(req: Request, res: Response) {
  res.status(201).json(await participants.joinEvent(eventId(req), me(req)));
}
export async function leave(req: Request, res: Response) {
  await participants.leaveEvent(eventId(req), me(req));
  res.status(204).end();
}
export async function addParticipant(req: Request, res: Response) {
  const { userId } = addParticipantSchema.parse(req.body);
  await participants.addParticipant(eventId(req), me(req), userId);
  res.status(201).json({ ok: true });
}
export async function removeParticipant(req: Request, res: Response) {
  await participants.removeParticipant(eventId(req), me(req), idParam.parse(req.params.participantId));
  res.status(204).end();
}

// My assignment (secret, own only)
export async function myAssignment(req: Request, res: Response) {
  res.json(await assignments.getMyAssignment(eventId(req), me(req)));
}
export async function reveal(req: Request, res: Response) {
  res.json(await assignments.markRevealed(eventId(req), me(req)));
}
export async function recipientWishlist(req: Request, res: Response) {
  res.json(await assignments.getRecipientWishlist(eventId(req), me(req)));
}
export async function updateProgress(req: Request, res: Response) {
  const input = giftProgressSchema.parse(req.body);
  res.json({ progress: await assignments.updateGiftProgress(eventId(req), me(req), input) });
}
export async function whiteElephantOrder(req: Request, res: Response) {
  res.json({ turns: await assignments.getWhiteElephantOrder(eventId(req), me(req)) });
}

// My wishlist
export async function myWishlist(req: Request, res: Response) {
  res.json(await wishlists.getMyWishlist(eventId(req), me(req)));
}
export async function addWishlistItem(req: Request, res: Response) {
  const input = wishlistItemSchema.parse(req.body);
  res.status(201).json({ item: await wishlists.addItem(eventId(req), me(req), input) });
}
export async function updateWishlistItem(req: Request, res: Response) {
  const input = updateWishlistItemSchema.parse(req.body);
  res.json({ item: await wishlists.updateItem(eventId(req), me(req), idParam.parse(req.params.itemId), input) });
}
export async function deleteWishlistItem(req: Request, res: Response) {
  await wishlists.deleteItem(eventId(req), me(req), idParam.parse(req.params.itemId));
  res.status(204).end();
}
export async function reorderWishlist(req: Request, res: Response) {
  const { itemIds } = reorderSchema.parse(req.body);
  res.json(await wishlists.reorderItems(eventId(req), me(req), itemIds));
}
