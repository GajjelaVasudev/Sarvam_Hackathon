import { CalendarError } from './calendar.errors.js';

export const DEFAULT_CALENDAR_TIMEZONE = 'Asia/Kolkata';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(requested?: string, fallback = DEFAULT_CALENDAR_TIMEZONE): string {
  const tz = requested?.trim() || fallback;
  if (!isValidTimeZone(tz)) {
    throw new CalendarError({
      code: 'BAD_REQUEST',
      message: `Invalid IANA timezone: ${tz}`,
      httpStatus: 400,
    });
  }
  return tz;
}

interface LocalDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getLocalParts(date: Date, timeZone: string): LocalDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Computes the UTC offset in milliseconds (local - UTC) for a given instant in `timeZone`.
 */
function getTimeZoneOffsetMs(instant: Date, timeZone: string): number {
  const local = getLocalParts(instant, timeZone);
  const asUtcMs = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  // Truncate sub-second ms so difference is exact to the second
  const truncatedInstantMs = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtcMs - truncatedInstantMs;
}

/**
 * Converts a local calendar date/time (YYYY-MM-DD HH:mm:00) in `timeZone`
 * into its exact UTC `Date`, properly handling daylight-saving transitions.
 */
export function localDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(naiveUtcMs), timeZone);
  const candidate = new Date(naiveUtcMs - offset1);
  // Re-evaluate offset at candidate instant in case DST switched between naive and candidate
  const offset2 = getTimeZoneOffsetMs(candidate, timeZone);
  return new Date(naiveUtcMs - offset2);
}

/**
 * Converts a local calendar date midnight (YYYY-MM-DD 00:00:00) in `timeZone`
 * into its exact UTC `Date`, properly handling daylight-saving transitions.
 */
export function localMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  return localDateTimeToUtc(year, month, day, 0, 0, timeZone);
}

export function getLocalDateString(date: Date, timeZone: string): string {
  const local = getLocalParts(date, timeZone);
  return formatIsoDate(local.year, local.month, local.day);
}

export function formatLocalTime(date: Date, timeZone: string): string {
  const local = getLocalParts(date, timeZone);
  return `${String(local.hour).padStart(2, '0')}:${String(local.minute).padStart(2, '0')}`;
}

export function parseIsoDateString(dateStr: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new CalendarError({
      code: 'BAD_REQUEST',
      message: `Invalid date format (expected YYYY-MM-DD): ${dateStr}`,
      httpStatus: 400,
    });
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new CalendarError({
      code: 'BAD_REQUEST',
      message: `Invalid calendar date: ${dateStr}`,
      httpStatus: 400,
    });
  }
  return { year, month, day };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/**
 * Returns the exact UTC [start, end) range for the local day containing `now` in `timeZone`.
 * Correctly yields 23h on spring-forward days and 25h on fall-back days.
 */
export function getLocalDayBounds(
  timeZone: string,
  now: Date = new Date(),
): { date: string; timeZone: string; timeMin: Date; timeMax: Date } {
  const local = getLocalParts(now, timeZone);
  const next = addCalendarDays(local.year, local.month, local.day, 1);
  return {
    date: formatIsoDate(local.year, local.month, local.day),
    timeZone,
    timeMin: localMidnightToUtc(local.year, local.month, local.day, timeZone),
    timeMax: localMidnightToUtc(next.year, next.month, next.day, timeZone),
  };
}

/**
 * Returns the exact UTC [start, end) range starting at `now` and ending at local midnight
 * `days` calendar days ahead in `timeZone`.
 */
export function getUpcomingBounds(
  timeZone: string,
  days: number,
  now: Date = new Date(),
): { timeZone: string; days: number; timeMin: Date; timeMax: Date } {
  const local = getLocalParts(now, timeZone);
  const endDate = addCalendarDays(local.year, local.month, local.day, days);
  return {
    timeZone,
    days,
    timeMin: now,
    timeMax: localMidnightToUtc(endDate.year, endDate.month, endDate.day, timeZone),
  };
}
