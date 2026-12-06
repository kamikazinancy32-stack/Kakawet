/**
 * Time-zone helpers.
 *
 * The organiser picks dates as "wall-clock" times in the event's time zone, e.g.
 * "2026-12-24T18:00" in "Africa/Kigali". We store every timestamp in UTC
 * (the universal reference) and convert back to the event's zone for display.
 */

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** How many minutes `timeZone` is ahead of UTC at the given instant. */
function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - instant.getTime()) / 60_000);
}

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** Converts "YYYY-MM-DDTHH:mm" in `timeZone` to the matching UTC instant. */
export function zonedWallTimeToUtc(wallTime: string, timeZone: string): Date {
  const m = WALL_TIME.exec(wallTime);
  if (!m) throw new Error(`Invalid date-time "${wallTime}". Expected YYYY-MM-DDTHH:mm.`);
  const [, y, mo, d, h, mi, s] = m;
  const naiveUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
  // Guess using the offset at the naive instant, then correct once (handles DST edges).
  let result = naiveUtc - offsetMinutes(new Date(naiveUtc), timeZone) * 60_000;
  result = naiveUtc - offsetMinutes(new Date(result), timeZone) * 60_000;
  return new Date(result);
}

/** Converts a UTC instant to "YYYY-MM-DDTHH:mm" in `timeZone` (for edit forms). */
export function utcToZonedWallTime(instant: Date, timeZone: string): string {
  const shifted = new Date(instant.getTime() + offsetMinutes(instant, timeZone) * 60_000);
  return shifted.toISOString().slice(0, 16);
}
