import { Router } from 'express';
import type { ZodTypeAny } from 'zod';
import type { CalendarOAuthService } from '../modules/calendar/calendar.oauth.js';
import type { CalendarService } from '../modules/calendar/calendar.service.js';
import {
  customRangeEventsQuerySchema,
  freeSlotsQuerySchema,
  todayEventsQuerySchema,
  upcomingEventsQuerySchema,
} from '../modules/calendar/calendar.types.js';

function parseQuery<T extends ZodTypeAny>(schema: T, query: unknown) {
  return schema.safeParse(query);
}

export function createCalendarRouter(
  calendarOAuth: CalendarOAuthService,
  calendarService?: CalendarService,
): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.status(200).json({
      success: true,
      data: calendarOAuth.getConnectionStatus(),
    });
  });

  router.get('/auth/url', (_req, res, next) => {
    try {
      const auth = calendarOAuth.createAuthorizationUrl();
      res.status(200).json({
        success: true,
        data: auth,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/callback', async (req, res, next) => {
    try {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const status = await calendarOAuth.handleCallback(code, state);

      res.status(200).json({
        success: true,
        data: status,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/disconnect', async (_req, res, next) => {
    try {
      await calendarOAuth.disconnect();
      res.status(200).json({
        success: true,
        data: calendarOAuth.getConnectionStatus(),
      });
    } catch (err) {
      next(err);
    }
  });

  if (calendarService) {
    router.get('/events/today', async (req, res, next) => {
      try {
        const parsed = parseQuery(todayEventsQuerySchema, req.query);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid query parameters.',
              details: parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              })),
            },
          });
          return;
        }
        const data = await calendarService.getTodayEvents(parsed.data);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    });

    router.get('/events/upcoming', async (req, res, next) => {
      try {
        const parsed = parseQuery(upcomingEventsQuerySchema, req.query);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid query parameters.',
              details: parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              })),
            },
          });
          return;
        }
        const data = await calendarService.getUpcomingEvents(parsed.data);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    });

    router.get('/events', async (req, res, next) => {
      try {
        const parsed = parseQuery(customRangeEventsQuerySchema, req.query);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid query parameters.',
              details: parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              })),
            },
          });
          return;
        }
        const data = await calendarService.getEventsInRange(parsed.data);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    });

    router.get('/free-slots', async (req, res, next) => {
      try {
        const parsed = parseQuery(freeSlotsQuerySchema, req.query);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid query parameters.',
              details: parsed.error.issues.map((i) => ({
                path: i.path.join('.'),
                message: i.message,
              })),
            },
          });
          return;
        }
        const data = await calendarService.getFreeSlots(parsed.data);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    });
  }

  return router;
}
