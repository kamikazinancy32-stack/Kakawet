/**
 * Formatting helpers shared by many pages.
 */
import type { EventStatus, GiftProgressStatus } from './models';

export function formatMoney(cents: number | null | undefined, currency: string): string {
  if (cents == null) return '';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function formatBudget(min: number | null, max: number | null, currency: string): string {
  if (min == null && max == null) return 'No budget set';
  if (min != null && max != null) return min === max ? formatMoney(min, currency) : `${formatMoney(min, currency)} – ${formatMoney(max, currency)}`;
  if (min != null) return `From ${formatMoney(min, currency)}`;
  return `Up to ${formatMoney(max, currency)}`;
}

/** Shows a date in the EVENT's time zone, e.g. "Wed, Dec 24, 6:00 PM (Africa/Kigali)". */
export function formatInZone(iso: string | null | undefined, timeZone: string, withZone = true): string {
  if (!iso) return '';
  const text = new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
  return withZone ? `${text} (${timeZone.replace(/_/g, ' ')})` : text;
}

export function formatDateShort(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone, month: 'short', day: 'numeric' }).format(new Date(iso));
}

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
  ];
  for (const [unit, ms] of units) if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  return diff >= 0 ? 'in a moment' : 'just now';
}

export const STATUS_LABEL: Record<EventStatus, string> = {
  DRAFT: 'Draft',
  REGISTRATION_OPEN: 'Registration open',
  REGISTRATION_CLOSED: 'Needs attention',
  SCHEDULED: 'Draw scheduled',
  DRAW_COMPLETED: 'Draw completed',
  EXCHANGE_COMPLETED: 'Exchange completed',
  CANCELLED: 'Cancelled',
};

export const PROGRESS_STEPS: Array<{ value: GiftProgressStatus; label: string; emoji: string }> = [
  { value: 'NOT_STARTED', label: 'Not started', emoji: '💭' },
  { value: 'PLANNING', label: 'Planning', emoji: '📝' },
  { value: 'GIFT_SELECTED', label: 'Gift selected', emoji: '🎯' },
  { value: 'GIFT_PURCHASED', label: 'Gift purchased', emoji: '🛍️' },
  { value: 'GIFT_PREPARED', label: 'Wrapped & ready', emoji: '🎁' },
];

export function progressLabel(status: GiftProgressStatus | undefined): string {
  return PROGRESS_STEPS.find((s) => s.value === status)?.label ?? 'Not started';
}

export function progressIndex(status: GiftProgressStatus | undefined): number {
  return Math.max(0, PROGRESS_STEPS.findIndex((s) => s.value === status));
}

export const GAME_MODE_LABEL = { SECRET_SANTA: 'Secret Santa', WHITE_ELEPHANT: 'White Elephant' } as const;

/** All IANA time zones the browser knows, for the event form. */
export function timeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  return intl.supportedValuesOf?.('timeZone') ?? ['UTC'];
}

export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
