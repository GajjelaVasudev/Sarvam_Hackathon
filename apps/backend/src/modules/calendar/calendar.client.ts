import { CalendarError } from './calendar.errors.js';
import type { NormalizedCalendarEvent } from './calendar.types.js';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGES = 5;

interface GoogleEventDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

interface GoogleCalendarEventItem {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
  recurringEventId?: string;
  originalStartTime?: GoogleEventDateTime;
}

interface GoogleCalendarListResponse {
  timeZone?: string;
  items?: GoogleCalendarEventItem[];
  nextPageToken?: string;
}

export interface CalendarClientOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ListEventsParams {
  timeMin: string;
  timeMax: string;
  maxEvents: number;
  timeZone?: string;
  includeDescriptions?: boolean;
}

export interface ListEventsResult {
  events: NormalizedCalendarEvent[];
  calendarTimeZone: string | null;
  truncated: boolean;
}

export function normalizeCalendarEvent(
  raw: GoogleCalendarEventItem,
  fallbackTimeZone: string | null,
  includeDescriptions = false,
): NormalizedCalendarEvent | null {
  if (!raw.id || !raw.start || !raw.end) {
    return null;
  }

  const isAllDay = Boolean(raw.start.date && !raw.start.dateTime);
  const start = raw.start.dateTime ?? raw.start.date;
  const end = raw.end.dateTime ?? raw.end.date;
  if (!start || !end) {
    return null;
  }

  const event: NormalizedCalendarEvent = {
    id: raw.id,
    summary: raw.summary?.trim() || '(No title)',
    start,
    end,
    timeZone: raw.start.timeZone ?? raw.end.timeZone ?? fallbackTimeZone,
    isAllDay,
    status: raw.status ?? 'confirmed',
    isRecurring: Boolean(raw.recurringEventId),
  };

  if (includeDescriptions && raw.description) {
    event.description = raw.description;
  }
  if (raw.location) {
    event.location = raw.location;
  }
  if (raw.recurringEventId) {
    event.recurringEventId = raw.recurringEventId;
  }
  const origStart = raw.originalStartTime?.dateTime ?? raw.originalStartTime?.date;
  if (origStart) {
    event.originalStartTime = origStart;
  }

  return event;
}

export class CalendarClient {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: CalendarClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async listEvents(accessToken: string, params: ListEventsParams): Promise<ListEventsResult> {
    const events: NormalizedCalendarEvent[] = [];
    let pageToken: string | undefined;
    let calendarTimeZone: string | null = params.timeZone ?? null;
    let truncated = false;

    for (let page = 0; page < MAX_PAGES; page++) {
      const remaining = params.maxEvents - events.length;
      if (remaining <= 0) {
        truncated = Boolean(pageToken);
        break;
      }

      const maxResults = Math.min(Math.max(remaining, 1), DEFAULT_PAGE_SIZE);
      const query = new URLSearchParams({
        timeMin: params.timeMin,
        timeMax: params.timeMax,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: String(maxResults),
      });
      if (params.timeZone) {
        query.set('timeZone', params.timeZone);
      }
      if (pageToken) {
        query.set('pageToken', pageToken);
      }

      const data = await this.requestJson<GoogleCalendarListResponse>(
        accessToken,
        `${CALENDAR_API_BASE}?${query.toString()}`,
      );

      if (data.timeZone) {
        calendarTimeZone = data.timeZone;
      }

      for (const item of data.items ?? []) {
        const normalized = normalizeCalendarEvent(
          item,
          calendarTimeZone,
          params.includeDescriptions ?? false,
        );
        if (normalized) {
          events.push(normalized);
          if (events.length >= params.maxEvents) {
            truncated = Boolean(data.nextPageToken);
            break;
          }
        }
      }

      if (!data.nextPageToken || events.length >= params.maxEvents) {
        break;
      }
      pageToken = data.nextPageToken;
      if (page === MAX_PAGES - 1) {
        truncated = true;
      }
    }

    // Ensure deterministic chronological ordering across mixed all-day & timed events
    events.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    return {
      events,
      calendarTimeZone,
      truncated,
    };
  }

  private async requestJson<T>(accessToken: string, url: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const msg = errPayload.error?.message;

        if (response.status === 401 || response.status === 403) {
          throw new CalendarError({
            code: 'CALENDAR_AUTH_ERROR',
            message: msg || 'Google Calendar authorization failed or insufficient permissions.',
            httpStatus: 401,
            providerStatus: response.status,
          });
        }
        if (response.status === 429) {
          throw new CalendarError({
            code: 'CALENDAR_RATE_LIMIT',
            message: msg || 'Google Calendar API rate limit exceeded.',
            httpStatus: 429,
            providerStatus: response.status,
          });
        }
        throw new CalendarError({
          code: 'CALENDAR_PROVIDER_ERROR',
          message: msg || `Google Calendar API error (HTTP ${response.status}).`,
          httpStatus: 502,
          providerStatus: response.status,
        });
      }

      return (await response.json()) as T;
    } catch (err) {
      if (err instanceof CalendarError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new CalendarError({
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Google Calendar API request timed out.'
          : 'Network error while reaching Google Calendar API.',
        httpStatus: isAbort ? 504 : 502,
        cause: err,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
