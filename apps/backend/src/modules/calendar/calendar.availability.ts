import { CalendarError } from './calendar.errors.js';
import {
  addCalendarDays,
  formatLocalTime,
  getLocalDateString,
  localDateTimeToUtc,
  localMidnightToUtc,
  parseIsoDateString,
} from './calendar.time.js';
import type { NormalizedCalendarEvent } from './calendar.types.js';

export interface TimeInterval {
  startMs: number;
  endMs: number;
}

export interface FreeSlot {
  start: string;
  end: string;
  durationMinutes: number;
  localStart: string;
  localEnd: string;
}

export interface CalculateFreeSlotsInput {
  events: NormalizedCalendarEvent[];
  date?: string;
  timeZone: string;
  workingStart: string;
  workingEnd: string;
  minMinutes: number;
  bufferBefore: number;
  bufferAfter: number;
  truncated?: boolean;
  now?: Date;
}

export interface FreeSlotsResult {
  date: string;
  timeZone: string;
  workingHours: {
    start: string;
    end: string;
  };
  minMinutes: number;
  buffers: {
    beforeMinutes: number;
    afterMinutes: number;
  };
  complete: boolean;
  warning: string | null;
  slotCount: number;
  totalAvailableMinutes: number;
  freeSlots: FreeSlot[];
}

const TIME_OF_DAY_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeOfDay(value: string): { hour: number; minute: number; totalMinutes: number } {
  const match = TIME_OF_DAY_REGEX.exec(value.trim());
  if (!match) {
    throw new CalendarError({
      code: 'BAD_REQUEST',
      message: `Invalid working hour time (expected HH:mm): ${value}`,
      httpStatus: 400,
    });
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return { hour, minute, totalMinutes: hour * 60 + minute };
}

export function getWorkingWindow(
  dateStr: string,
  timeZone: string,
  workingStart: string,
  workingEnd: string,
): TimeInterval {
  const startParsed = parseTimeOfDay(workingStart);
  const endParsed = parseTimeOfDay(workingEnd);

  if (startParsed.totalMinutes === endParsed.totalMinutes) {
    throw new CalendarError({
      code: 'BAD_REQUEST',
      message: 'workingStart and workingEnd must not be identical.',
      httpStatus: 400,
    });
  }

  const { year, month, day } = parseIsoDateString(dateStr);
  const windowStart = localDateTimeToUtc(
    year,
    month,
    day,
    startParsed.hour,
    startParsed.minute,
    timeZone,
  );

  // Support overnight working hours (e.g. 22:00 -> 02:00 next local day)
  const endDate =
    endParsed.totalMinutes < startParsed.totalMinutes
      ? addCalendarDays(year, month, day, 1)
      : { year, month, day };

  const windowEnd = localDateTimeToUtc(
    endDate.year,
    endDate.month,
    endDate.day,
    endParsed.hour,
    endParsed.minute,
    timeZone,
  );

  return {
    startMs: windowStart.getTime(),
    endMs: windowEnd.getTime(),
  };
}

export function eventToBusyInterval(
  event: NormalizedCalendarEvent,
  timeZone: string,
): TimeInterval | null {
  if (event.status === 'cancelled') {
    return null;
  }

  if (event.isAllDay) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(event.start) || !/^\d{4}-\d{2}-\d{2}$/.test(event.end)) {
      return null;
    }
    const s = parseIsoDateString(event.start);
    const e = parseIsoDateString(event.end);
    const startMs = localMidnightToUtc(s.year, s.month, s.day, timeZone).getTime();
    const endMs = localMidnightToUtc(e.year, e.month, e.day, timeZone).getTime();
    return endMs > startMs ? { startMs, endMs } : null;
  }

  if (!event.start || !event.end) {
    return null;
  }
  const startMs = Date.parse(event.start);
  const endMs = Date.parse(event.end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return null;
  }
  return { startMs, endMs };
}

export function applyBuffers(
  intervals: TimeInterval[],
  bufferBeforeMinutes: number,
  bufferAfterMinutes: number,
): TimeInterval[] {
  const beforeMs = Math.max(0, bufferBeforeMinutes) * 60_000;
  const afterMs = Math.max(0, bufferAfterMinutes) * 60_000;
  return intervals
    .filter((i) => i.endMs > i.startMs)
    .map((i) => ({
      startMs: i.startMs - beforeMs,
      endMs: i.endMs + afterMs,
    }));
}

export function mergeBusyIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const valid = intervals
    .filter((i) => i.endMs > i.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  if (valid.length === 0) return [];

  const merged: TimeInterval[] = [{ ...valid[0] }];
  for (let idx = 1; idx < valid.length; idx++) {
    const current = valid[idx];
    const last = merged[merged.length - 1];
    if (current.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, current.endMs);
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

export function applyWorkingHours(
  intervals: TimeInterval[],
  window: TimeInterval,
): TimeInterval[] {
  const clipped: TimeInterval[] = [];
  for (const interval of intervals) {
    const startMs = Math.max(interval.startMs, window.startMs);
    const endMs = Math.min(interval.endMs, window.endMs);
    if (endMs > startMs) {
      clipped.push({ startMs, endMs });
    }
  }
  return clipped;
}

export function subtractBusyIntervals(
  window: TimeInterval,
  busyIntervals: TimeInterval[],
): TimeInterval[] {
  if (window.endMs <= window.startMs) return [];
  const merged = mergeBusyIntervals(applyWorkingHours(busyIntervals, window));

  const free: TimeInterval[] = [];
  let cursor = window.startMs;

  for (const busy of merged) {
    if (busy.startMs > cursor) {
      free.push({ startMs: cursor, endMs: busy.startMs });
    }
    cursor = Math.max(cursor, busy.endMs);
  }

  if (cursor < window.endMs) {
    free.push({ startMs: cursor, endMs: window.endMs });
  }

  return free;
}

export function filterMinimumDuration(
  intervals: TimeInterval[],
  minMinutes: number,
): TimeInterval[] {
  const minMs = minMinutes * 60_000;
  return intervals.filter((i) => i.endMs - i.startMs >= minMs);
}

export function calculateFreeSlots(input: CalculateFreeSlotsInput): FreeSlotsResult {
  const now = input.now ?? new Date();
  const todayStr = getLocalDateString(now, input.timeZone);
  const dateStr = input.date?.trim() || todayStr;

  // Validate date format & reject past dates
  parseIsoDateString(dateStr);
  if (dateStr < todayStr) {
    throw new CalendarError({
      code: 'BAD_REQUEST',
      message: `Cannot calculate availability for past date ${dateStr} (today is ${todayStr} in ${input.timeZone}).`,
      httpStatus: 400,
    });
  }

  // Validate & build working window
  const fullWindow = getWorkingWindow(
    dateStr,
    input.timeZone,
    input.workingStart,
    input.workingEnd,
  );

  // Never invent free slots when upstream pagination was truncated/incomplete
  if (input.truncated) {
    return {
      date: dateStr,
      timeZone: input.timeZone,
      workingHours: { start: input.workingStart, end: input.workingEnd },
      minMinutes: input.minMinutes,
      buffers: {
        beforeMinutes: input.bufferBefore,
        afterMinutes: input.bufferAfter,
      },
      complete: false,
      warning:
        'Calendar event retrieval was truncated; free slots were withheld to avoid recommending occupied time.',
      slotCount: 0,
      totalAvailableMinutes: 0,
      freeSlots: [],
    };
  }

  // Exclude elapsed time when querying today
  const effectiveWindow: TimeInterval = {
    startMs: dateStr === todayStr ? Math.max(fullWindow.startMs, now.getTime()) : fullWindow.startMs,
    endMs: fullWindow.endMs,
  };

  const rawBusy = input.events
    .map((event) => eventToBusyInterval(event, input.timeZone))
    .filter((interval): interval is TimeInterval => interval !== null);

  const bufferedBusy = applyBuffers(rawBusy, input.bufferBefore, input.bufferAfter);
  const freeIntervals = filterMinimumDuration(
    subtractBusyIntervals(effectiveWindow, bufferedBusy),
    input.minMinutes,
  );

  const freeSlots: FreeSlot[] = freeIntervals.map((slot) => {
    const startDate = new Date(slot.startMs);
    const endDate = new Date(slot.endMs);
    return {
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      durationMinutes: Math.floor((slot.endMs - slot.startMs) / 60_000),
      localStart: formatLocalTime(startDate, input.timeZone),
      localEnd: formatLocalTime(endDate, input.timeZone),
    };
  });

  const totalAvailableMinutes = freeSlots.reduce((sum, s) => sum + s.durationMinutes, 0);

  return {
    date: dateStr,
    timeZone: input.timeZone,
    workingHours: { start: input.workingStart, end: input.workingEnd },
    minMinutes: input.minMinutes,
    buffers: {
      beforeMinutes: input.bufferBefore,
      afterMinutes: input.bufferAfter,
    },
    complete: true,
    warning: null,
    slotCount: freeSlots.length,
    totalAvailableMinutes,
    freeSlots,
  };
}
