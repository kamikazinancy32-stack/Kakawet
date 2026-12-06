/**
 * The caller's OWN wishlist for an event. (Reading the recipient's wishlist
 * lives in assignment.service.ts because it depends on the secret assignment.)
 *
 * Every item query includes `wishlistId: <my wishlist>` so nobody can edit or
 * delete somebody else's items by guessing an id.
 */
import { prisma } from '../lib/prisma.js';
import { badRequest, notFound } from '../utils/errors.js';
import { requireParticipant } from './access.service.js';

const MAX_ITEMS = 50;

type ItemInput = {
  name?: string;
  description?: string | null;
  imageUrl?: string | null;
  priceCents?: number | null;
  url?: string | null;
};

async function loadMyWishlist(eventId: string, userId: string) {
  const { event, participant } = await requireParticipant(eventId, userId);
  const wishlist = await prisma.wishlist.upsert({
    where: { participantId: participant.id },
    create: { participantId: participant.id },
    update: {},
  });
  const locksAt = event.wishlistDeadline ?? event.exchangeAt;
  const editable = event.status !== 'CANCELLED' && event.status !== 'EXCHANGE_COMPLETED' && new Date() < locksAt;
  return { event, wishlist, editable, locksAt };
}

async function loadEditable(eventId: string, userId: string) {
  const ctx = await loadMyWishlist(eventId, userId);
  if (!ctx.editable) throw badRequest('WISHLIST_LOCKED', 'The wishlist deadline for this event has passed.');
  return ctx;
}

export async function getMyWishlist(eventId: string, userId: string) {
  const { event, wishlist, editable, locksAt } = await loadMyWishlist(eventId, userId);
  const items = await prisma.wishlistItem.findMany({ where: { wishlistId: wishlist.id }, orderBy: { position: 'asc' } });
  return {
    eventId,
    eventName: event.name,
    currency: event.currency,
    budgetMinCents: event.budgetMinCents,
    budgetMaxCents: event.budgetMaxCents,
    wishlistRequired: event.wishlistRequired,
    editable,
    locksAt,
    timezone: event.timezone,
    items,
  };
}

export async function addItem(eventId: string, userId: string, input: ItemInput & { name: string }) {
  const { wishlist } = await loadEditable(eventId, userId);
  const count = await prisma.wishlistItem.count({ where: { wishlistId: wishlist.id } });
  if (count >= MAX_ITEMS) throw badRequest('WISHLIST_FULL', `A wishlist can have at most ${MAX_ITEMS} items.`);
  const last = await prisma.wishlistItem.aggregate({ where: { wishlistId: wishlist.id }, _max: { position: true } });
  return prisma.wishlistItem.create({
    data: { ...input, wishlistId: wishlist.id, position: (last._max.position ?? -1) + 1 },
  });
}

export async function updateItem(eventId: string, userId: string, itemId: string, input: ItemInput) {
  const { wishlist } = await loadEditable(eventId, userId);
  const { count } = await prisma.wishlistItem.updateMany({ where: { id: itemId, wishlistId: wishlist.id }, data: input });
  if (count === 0) throw notFound('Wishlist item');
  return prisma.wishlistItem.findUniqueOrThrow({ where: { id: itemId } });
}

export async function deleteItem(eventId: string, userId: string, itemId: string) {
  const { wishlist } = await loadEditable(eventId, userId);
  const { count } = await prisma.wishlistItem.deleteMany({ where: { id: itemId, wishlistId: wishlist.id } });
  if (count === 0) throw notFound('Wishlist item');
}

/** `itemIds` must contain exactly the ids of my items, in the new order. */
export async function reorderItems(eventId: string, userId: string, itemIds: string[]) {
  const { wishlist } = await loadEditable(eventId, userId);
  const current = await prisma.wishlistItem.findMany({ where: { wishlistId: wishlist.id }, select: { id: true } });
  const currentIds = new Set(current.map((i) => i.id));
  if (itemIds.length !== currentIds.size || new Set(itemIds).size !== itemIds.length || !itemIds.every((id) => currentIds.has(id))) {
    throw badRequest('INVALID_ORDER', 'The new order must include each of your items exactly once.');
  }
  await prisma.$transaction(
    itemIds.map((id, position) => prisma.wishlistItem.update({ where: { id }, data: { position } })),
  );
  return getMyWishlist(eventId, userId);
}
