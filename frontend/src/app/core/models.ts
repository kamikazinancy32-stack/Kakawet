/**
 * TypeScript shapes of the JSON the Kakawet API returns.
 * Keeping them in one file makes the frontend ↔ backend contract easy to read.
 * Dates arrive as ISO strings (JSON has no Date type).
 */

export type GroupRole = 'ADMIN' | 'MEMBER';
export type GameMode = 'SECRET_SANTA' | 'WHITE_ELEPHANT';
export type EventStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'SCHEDULED'
  | 'DRAW_COMPLETED'
  | 'EXCHANGE_COMPLETED'
  | 'CANCELLED';
export type GiftProgressStatus = 'NOT_STARTED' | 'PLANNING' | 'GIFT_SELECTED' | 'GIFT_PURCHASED' | 'GIFT_PREPARED';

export interface User {
  id: string;
  email: string | null;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  accountType: 'STANDARD' | 'MANAGED';
  platformRole: 'USER' | 'PLATFORM_ADMIN';
  mustSetPassword: boolean;
  emailNotifications: boolean;
  createdAt: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  description: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  myRole: GroupRole;
  membershipStatus: 'ACTIVE' | 'PENDING';
  memberCount: number;
  activeEventCount: number;
  createdAt: string;
}

export interface GroupDetail {
  id: string;
  name: string;
  description: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  requireApproval: boolean;
  createdAt: string;
  archivedAt: string | null;
  myRole: GroupRole;
  memberCount: number;
  pendingCount: number;
}

export interface Member {
  membershipId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: GroupRole;
  status: 'ACTIVE' | 'PENDING';
  joinedAt: string;
  isManaged: boolean;
  awaitingFirstSignIn?: boolean;
  isMe: boolean;
}

export interface Invitation {
  id: string;
  label: string | null;
  email: string | null;
  expiresAt: string | null;
  maxUses: number | null;
  useCount: number;
  revokedAt: string | null;
  createdAt: string;
  state: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'USED_UP';
}

export interface CreatedInvitation {
  invitation: Invitation;
  link: string;
  token: string;
  code: string;
}

export interface ManagedProfileCredentials {
  userId: string;
  displayName: string;
  username: string;
  accessCode: string;
}

export interface KakawetEvent {
  id: string;
  groupId: string;
  name: string;
  description: string | null;
  gameMode: GameMode;
  status: EventStatus;
  timezone: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  drawAt: string;
  exchangeAt: string;
  wishlistDeadline: string | null;
  wishlistLocksAt: string;
  currency: string;
  budgetMinCents: number | null;
  budgetMaxCents: number | null;
  wishlistRequired: boolean;
  autoEnrollMembers: boolean;
  drawBlockedReason: string | null;
  publishedAt: string | null;
  drawCompletedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  wallTimes: {
    registrationOpensAt: string;
    registrationClosesAt: string;
    drawAt: string;
    exchangeAt: string;
    wishlistDeadline: string | null;
  };
}

export interface EventListItem extends KakawetEvent {
  participantCount: number;
  isParticipant: boolean;
  groupName?: string;
}

export interface DrawReadiness {
  participantCount: number;
  isValid: boolean;
  message: string | null;
  code: string | null;
  jobStatus: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'BLOCKED' | 'FAILED' | null;
  blockedReason: string | null;
}

export interface EventDetail {
  event: KakawetEvent;
  group: { id: string; name: string; status: string };
  isAdmin: boolean;
  isParticipant: boolean;
  myWishlistItemCount: number;
  canJoin: boolean;
  canLeave: boolean;
  registrationWindowOpen: boolean;
  draw: DrawReadiness;
  serverTime: string;
}

export interface Participant {
  participantId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  isManaged: boolean;
  hasWishlist: boolean;
  joinedAt: string;
  isMe: boolean;
}

export interface GiftProgress {
  status: GiftProgressStatus;
  note: string | null;
  updatedAt: string | null;
}

export interface PersonRef {
  displayName: string;
  avatarUrl: string | null;
}

export interface MyAssignment {
  eventId: string;
  eventName: string;
  gameMode: GameMode;
  eventStatus: EventStatus;
  drawAt: string;
  exchangeAt: string;
  timezone: string;
  currency: string;
  budgetMinCents: number | null;
  budgetMaxCents: number | null;
  assigned: boolean;
  picked: boolean;
  revealed: boolean;
  recipient: PersonRef | null;
  progress: GiftProgress | null;
}

export interface AssignmentSummary {
  eventId: string;
  eventName: string;
  eventStatus: EventStatus;
  group: { id: string; name: string };
  exchangeAt: string;
  timezone: string;
  currency: string;
  budgetMinCents: number | null;
  budgetMaxCents: number | null;
  assigned: boolean;
  picked: boolean;
  revealed: boolean;
  recipient: PersonRef | null;
  progress: GiftProgress | null;
}

export interface WishlistItem {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  priceCents: number | null;
  url: string | null;
  position: number;
  createdAt: string;
}

export interface MyWishlist {
  eventId: string;
  eventName: string;
  currency: string;
  budgetMinCents: number | null;
  budgetMaxCents: number | null;
  wishlistRequired: boolean;
  editable: boolean;
  locksAt: string;
  timezone: string;
  items: WishlistItem[];
}

export interface RecipientWishlist {
  recipient: PersonRef;
  items: WishlistItem[];
}

export interface Turn {
  position: number;
  displayName: string;
  avatarUrl: string | null;
  isMe: boolean;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Dashboard {
  groups: GroupSummary[];
  upcomingEvents: EventListItem[];
  assignments: AssignmentSummary[];
  unreadNotifications: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: Array<{ path: string; message: string }> };
}
