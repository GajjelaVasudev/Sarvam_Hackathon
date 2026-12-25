import {
  calculateFreeSlots,
  getWorkingWindow,
  type FreeSlotsResult,
} from './calendar.availability.js';
import type { CalendarClient } from './calendar.client.js';
import { CalendarError } from './calendar.errors.js';
import type { CalendarOAuthService } from './calendar.oauth.js';
import {
  getLocalDateString,
  getLocalDayBounds,
  getUpcomingBounds,
  parseIsoDateString,
  resolveTimeZone,
} from './calendar.time.js';
import {
  MAX_CUSTOM_RANGE_DAYS,
  MAX_EVENTS_LIMIT,
  type NormalizedCalendarEvent,
} from './calendar.types.js';

const MAX_RANGE_MS = MAX_CUSTOM_RANGE_DAYS * 24 * 60 * 60 * 1000;

export interface CalendarEventsResponse {
  timeZone: string;
  timeMin: string;
  timeMax: string;
  date?: string;
  days?: number;
  count: number;
  truncated: boolean;
  events: NormalizedCalendarEvent[];
}

export class CalendarService {
  constructor(
    private readonly oauth: CalendarOAuthService,
    private readonly client: CalendarClient,
  ) {}

  async getTodayEvents(params: {
    timezone?: string;
    limit: number;
    includeDescriptions?: boolean;
    now?: Date;
  }): Promise<CalendarEventsResponse> {
    const timeZone = resolveTimeZone(params.timezone);
    const bounds = getLocalDayBounds(timeZone, params.now);
    const token = await this.oauth.getValidAccessToken();

    const result = await this.client.listEvents(token, {
      timeMin: bounds.timeMin.toISOString(),
      timeMax: bounds.timeMax.toISOString(),
      maxEvents: params.limit,
      timeZone,
      includeDescriptions: params.includeDescriptions,
    });

    return {
      timeZone,
      date: bounds.date,
      timeMin: bounds.timeMin.toISOString(),
      timeMax: bounds.timeMax.toISOString(),
      count: result.events.length,
      truncated: result.truncated,
      events: result.events,
    };
  }

  async getUpcomingEvents(params: {
    days: number;
    timezone?: string;
    limit: number;
    includeDescriptions?: boolean;
    now?: Date;
  }): Promise<CalendarEventsResponse> {
    const timeZone = resolveTimeZone(params.timezone);
    const bounds = getUpcomingBounds(timeZone, params.days, params.now);
    const token = await this.oauth.getValidAccessToken();

    const result = await this.client.listEvents(token, {
      timeMin: bounds.timeMin.toISOString(),
      timeMax: bounds.timeMax.toISOString(),
      maxEvents: params.limit,
      timeZone,
      includeDescriptions: params.includeDescriptions,
    });

    return {
      timeZone,
      days: bounds.days,
      timeMin: bounds.timeMin.toISOString(),
      timeMax: bounds.timeMax.toISOString(),
      count: result.events.length,
      truncated: result.truncated,
      events: result.events,
    };
  }

  async getEventsInRange(params: {
    from: string;
    to: string;
    timezone?: string;
    limit: number;
    includeDescriptions?: boolean;
  }): Promise<CalendarEventsResponse> {
    const timeZone = resolveTimeZone(params.timezone);
    const fromDate = new Date(params.from);
    const toDate = new Date(params.to);

    if (fromDate.getTime() >= toDate.getTime()) {
      throw new CalendarError({
        code: 'BAD_REQUEST',
        message: 'from timestamp must be strictly earlier than to timestamp.',
        httpStatus: 400,
      });
    }

    if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_MS) {
      throw new CalendarError({
        code: 'BAD_REQUEST',
        message: `Requested time range must not exceed ${MAX_CUSTOM_RANGE_DAYS} days.`,
        httpStatus: 400,
      });
    }

    const token = await this.oauth.getValidAccessToken();
    const result = await this.client.listEvents(token, {
      timeMin: fromDate.toISOString(),
      timeMax: toDate.toISOString(),
      maxEvents: params.limit,
      timeZone,
      includeDescriptions: params.includeDescriptions,
    });

    return {
      timeZone,
      timeMin: fromDate.toISOString(),
      timeMax: toDate.toISOString(),
      count: result.events.length,
      truncated: result.truncated,
      events: result.events,
    };
  }

  async getFreeSlots(params: {
    date?: string;
    timezone?: string;
    workingStart: string;
    workingEnd: string;
    minMinutes: number;
    bufferBefore: number;
    bufferAfter: number;
    now?: Date;
  }): Promise<FreeSlotsResult> {
    const now = params.now ?? new Date();
    const timeZone = resolveTimeZone(params.timezone);
    const todayStr = getLocalDateString(now, timeZone);
    const dateStr = params.date?.trim() || todayStr;

    parseIsoDateString(dateStr);
    if (dateStr < todayStr) {
      throw new CalendarError({
        code: 'BAD_REQUEST',
        message: `Cannot calculate availability for past date ${dateStr} (today is ${todayStr} in ${timeZone}).`,
        httpStatus: 400,
      });
    }

    // Validate working hours and expand query bounds to include buffers around the window
    const window = getWorkingWindow(dateStr, timeZone, params.workingStart, params.workingEnd);
    const queryMin = new Date(window.startMs - Math.max(0, params.bufferAfter) * 60_000);
    const queryMax = new Date(window.endMs + Math.max(0, params.bufferBefore) * 60_000);

    const token = await this.oauth.getValidAccessToken();
    const fetched = await this.client.listEvents(token, {
      timeMin: queryMin.toISOString(),
      timeMax: queryMax.toISOString(),
      maxEvents: MAX_EVENTS_LIMIT,
      timeZone,
      includeDescriptions: false,
    });

    return calculateFreeSlots({
      events: fetched.events,
      date: dateStr,
      timeZone,
      workingStart: params.workingStart,
      workingEnd: params.workingEnd,
      minMinutes: params.minMinutes,
      bufferBefore: params.bufferBefore,
      bufferAfter: params.bufferAfter,
      truncated: fetched.truncated,
      now,
    });
  }
}
