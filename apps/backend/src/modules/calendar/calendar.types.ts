import { z } from 'zod';

/**
 * Minimum Google Calendar scopes required for reading events and creating
 * explicitly approved focus-block events (excludes full calendar settings/ACL scope).
 */
export const CALENDAR_OAUTH_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export const MAX_UPCOMING_DAYS = 30;
export const MAX_CUSTOM_RANGE_DAYS = 31;
export const MAX_EVENTS_LIMIT = 100;
export const DEFAULT_EVENTS_LIMIT = 50;

export interface CalendarConnectionStatus {
  configured: boolean;
  connected: boolean;
  status: 'not_configured' | 'disconnected' | 'connected' | 'revoked' | 'error';
  email: string | null;
  scopes: string[];
  expiresAt: string | null;
}

export interface NormalizedCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  timeZone: string | null;
  isAllDay: boolean;
  status: string;
  location?: string;
  isRecurring: boolean;
  recurringEventId?: string;
  originalStartTime?: string;
}

export const todayEventsQuerySchema = z.object({
  timezone: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_EVENTS_LIMIT).optional().default(DEFAULT_EVENTS_LIMIT),
  includeDescriptions: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const upcomingEventsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(MAX_UPCOMING_DAYS).optional().default(7),
  timezone: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_EVENTS_LIMIT).optional().default(DEFAULT_EVENTS_LIMIT),
  includeDescriptions: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const isoDateTimeSchema = z
  .string({ required_error: 'ISO timestamp is required' })
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)) && /T/.test(value), {
    message: 'Must be a valid ISO-8601 timestamp',
  });

export const customRangeEventsQuerySchema = z.object({
  from: isoDateTimeSchema,
  to: isoDateTimeSchema,
  timezone: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_EVENTS_LIMIT).optional().default(DEFAULT_EVENTS_LIMIT),
  includeDescriptions: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const freeSlotsQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must use YYYY-MM-DD format')
    .optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  workingStart: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'workingStart must use HH:mm format')
    .optional()
    .default('09:00'),
  workingEnd: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'workingEnd must use HH:mm format')
    .optional()
    .default('21:00'),
  minMinutes: z.coerce.number().int().min(5).max(480).optional().default(15),
  bufferBefore: z.coerce.number().int().min(0).max(120).optional().default(5),
  bufferAfter: z.coerce.number().int().min(0).max(120).optional().default(5),
});
