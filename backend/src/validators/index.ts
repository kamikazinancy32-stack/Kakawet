/**
 * Request validation schemas (Zod).
 *
 * The backend NEVER trusts input from the browser - Angular form validation is
 * only for user experience. Every body/param is checked here before any
 * business logic runs. `schema.parse(x)` returns clean, typed data or throws a
 * ZodError that our error handler turns into a 400 response.
 */
import { z } from 'zod';
import { isValidTimeZone } from '../utils/time.js';

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(min, min === 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const httpsUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(2048)
    .url(`${label} must be a valid URL.`)
    .refine((u) => /^https?:\/\//i.test(u), `${label} must start with http:// or https://`);

export const idParam = z.string().uuid('Invalid id.');

export const password = z
  .string({ error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.');

// ─── Auth & profile ──────────────────────────────────────────────────────────

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.').max(254),
  password,
  displayName: trimmed(1, 60, 'Display name'),
});

export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1, 'Email or username is required.').max(254),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const setPasswordSchema = z.object({ newPassword: password });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: password,
});

export const updateProfileSchema = z.object({
  displayName: trimmed(1, 60, 'Display name').optional(),
  avatarUrl: httpsUrl('Avatar URL').nullable().optional(),
  emailNotifications: z.boolean().optional(),
});

// ─── Groups ──────────────────────────────────────────────────────────────────

export const createGroupSchema = z.object({
  name: trimmed(2, 80, 'Group name'),
  description: optionalText(500, 'Description'),
  requireApproval: z.boolean().optional().default(false),
});

export const updateGroupSchema = z.object({
  name: trimmed(2, 80, 'Group name').optional(),
  description: optionalText(500, 'Description'),
  requireApproval: z.boolean().optional(),
});

export const changeRoleSchema = z.object({ role: z.enum(['ADMIN', 'MEMBER']) });

export const createManagedProfileSchema = z.object({
  displayName: trimmed(1, 60, 'Name'),
});

// ─── Invitations ─────────────────────────────────────────────────────────────

export const createInvitationSchema = z.object({
  label: optionalText(80, 'Label'),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.').optional().nullable(),
  expiresInDays: z.number().int().min(1).max(365).optional().nullable(),
  maxUses: z.number().int().min(1).max(10_000).optional().nullable(),
});

export const invitationLookupSchema = z
  .object({
    token: z.string().trim().min(20).max(200).optional(),
    code: z.string().trim().min(4).max(20).optional(),
  })
  .refine((v) => Boolean(v.token) !== Boolean(v.code), 'Provide either an invitation link token or a code.');

// ─── Events ──────────────────────────────────────────────────────────────────

const wallTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Use the format YYYY-MM-DDTHH:mm.');

const money = z.number().int('Amounts are in cents.').min(0).max(100_000_000).optional().nullable();

const eventFields = {
  name: trimmed(2, 100, 'Event name'),
  description: optionalText(1000, 'Description'),
  gameMode: z.enum(['SECRET_SANTA', 'WHITE_ELEPHANT']),
  timezone: z.string().refine(isValidTimeZone, 'Unknown time zone.'),
  registrationOpensAt: wallTime,
  registrationClosesAt: wallTime,
  drawAt: wallTime,
  exchangeAt: wallTime,
  wishlistDeadline: wallTime.optional().nullable(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter code like USD or RWF.')
    .default('USD'),
  budgetMinCents: money,
  budgetMaxCents: money,
  wishlistRequired: z.boolean().default(false),
  autoEnrollMembers: z.boolean().default(false),
};

export const createEventSchema = z.object(eventFields);
export const updateEventSchema = z.object(eventFields).partial();
export type EventInput = z.infer<typeof createEventSchema>;
export type EventUpdateInput = z.infer<typeof updateEventSchema>;

export const addParticipantSchema = z.object({ userId: idParam });

// ─── Wishlists & progress ────────────────────────────────────────────────────

export const wishlistItemSchema = z.object({
  name: trimmed(1, 120, 'Item name'),
  description: optionalText(1000, 'Description'),
  imageUrl: httpsUrl('Image URL').nullable().optional(),
  priceCents: money,
  url: httpsUrl('Product link').nullable().optional(),
});
export const updateWishlistItemSchema = wishlistItemSchema.partial();

export const reorderSchema = z.object({
  itemIds: z.array(idParam).max(200),
});

export const giftProgressSchema = z.object({
  status: z.enum(['NOT_STARTED', 'PLANNING', 'GIFT_SELECTED', 'GIFT_PURCHASED', 'GIFT_PREPARED']),
  note: optionalText(1000, 'Note'),
});

// ─── Platform admin ──────────────────────────────────────────────────────────

export const adminUserQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
