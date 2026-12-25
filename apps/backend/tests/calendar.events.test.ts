import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { CalendarClient, normalizeCalendarEvent } from '../src/modules/calendar/calendar.client.js';
import { CalendarError } from '../src/modules/calendar/calendar.errors.js';
import { CalendarOAuthService } from '../src/modules/calendar/calendar.oauth.js';
import { CalendarService } from '../src/modules/calendar/calendar.service.js';
import { CalendarStore } from '../src/modules/calendar/calendar.store.js';
import { getLocalDayBounds, resolveTimeZone } from '../src/modules/calendar/calendar.time.js';
import { CALENDAR_OAUTH_SCOPES } from '../src/modules/calendar/calendar.types.js';
import { encryptSecret } from '../src/utils/crypto.js';

const TEST_ENC_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createHarness(options: {
  calendarFetch?: typeof fetch;
  oauthFetch?: typeof fetch;
  connected?: boolean;
  expiresAt?: string;
  status?: 'connected' | 'revoked' | 'error';
}) {
  const db = openDatabase(':memory:');
  const store = new CalendarStore(db);
  if (options.connected !== false) {
    store.saveConnection({
      email: 'student@university.edu',
      scopes: [...CALENDAR_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('secret-cal-token', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('secret-cal-refresh', TEST_ENC_KEY),
      expiresAt: options.expiresAt ?? new Date(Date.now() + 3600_000).toISOString(),
      status: options.status ?? 'connected',
    });
  }
  const oauth = new CalendarOAuthService({
    clientId: 'cal-cid',
    clientSecret: 'cal-csecret',
    redirectUrl: 'http://localhost:3000/api/calendar/auth/callback',
    encryptionKey: TEST_ENC_KEY,
    store,
    fetchImpl: options.oauthFetch,
  });
  const client = new CalendarClient({ fetchImpl: options.calendarFetch });
  const service = new CalendarService(oauth, client);
  return { db, store, oauth, client, service };
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('Timezone boundaries & DST handling', () => {
  it('computes 23-hour spring-forward and 25-hour fall-back local days for America/New_York', () => {
    // Spring forward: 2026-03-08 in America/New_York (EST -> EDT)
    const spring = getLocalDayBounds('America/New_York', new Date('2026-03-08T15:00:00Z'));
    assert.equal(spring.date, '2026-03-08');
    const springHours = (spring.timeMax.getTime() - spring.timeMin.getTime()) / 3600_000;
    assert.equal(springHours, 23);

    // Fall back: 2026-11-01 in America/New_York (EDT -> EST)
    const fall = getLocalDayBounds('America/New_York', new Date('2026-11-01T15:00:00Z'));
    assert.equal(fall.date, '2026-11-01');
    const fallHours = (fall.timeMax.getTime() - fall.timeMin.getTime()) / 3600_000;
    assert.equal(fallHours, 25);
  });

  it('rejects invalid IANA timezones', () => {
    assert.throws(
      () => resolveTimeZone('Mars/Olympus_Mons'),
      (err: unknown) => err instanceof CalendarError && err.code === 'BAD_REQUEST',
    );
  });
});

describe('Event normalization', () => {
  it('handles timed offset, all-day, midnight-crossing, recurring, cancelled, and minimal events', () => {
    const allDay = normalizeCalendarEvent(
      {
        id: 'ev-allday',
        summary: 'Exam Day',
        start: { date: '2026-12-26' },
        end: { date: '2026-12-27' },
        status: 'confirmed',
      },
      'Asia/Kolkata',
    )!;
    assert.equal(allDay.isAllDay, true);
    assert.equal(allDay.start, '2026-12-26');
    assert.equal(allDay.description, undefined);

    const recurring = normalizeCalendarEvent(
      {
        id: 'ev-rec_20261226',
        summary: 'Study Group',
        description: 'Private notes',
        location: 'Library 2F',
        start: { dateTime: '2026-12-26T23:00:00+05:30', timeZone: 'Asia/Kolkata' },
        end: { dateTime: '2026-12-27T01:00:00+05:30', timeZone: 'Asia/Kolkata' },
        recurringEventId: 'ev-rec',
        originalStartTime: { dateTime: '2026-12-26T23:00:00+05:30' },
        status: 'confirmed',
      },
      null,
      false,
    )!;
    assert.equal(recurring.isAllDay, false);
    assert.equal(recurring.isRecurring, true);
    assert.equal(recurring.recurringEventId, 'ev-rec');
    assert.equal(recurring.description, undefined); // omitted unless requested

    const cancelled = normalizeCalendarEvent(
      {
        id: 'ev-cancelled',
        start: { dateTime: '2026-12-26T10:00:00Z' },
        end: { dateTime: '2026-12-26T11:00:00Z' },
        status: 'cancelled',
      },
      'UTC',
    )!;
    assert.equal(cancelled.summary, '(No title)');
    assert.equal(cancelled.status, 'cancelled');
  });
});

describe('CalendarClient & CalendarService retrieval', () => {
  it('supports pagination via nextPageToken and handles empty calendars', async () => {
    let pageCall = 0;
    const h = createHarness({
      calendarFetch: async (input) => {
        const url = String(input);
        assert.ok(url.includes('singleEvents=true'));
        assert.ok(url.includes('orderBy=startTime'));
        pageCall++;
        if (pageCall === 1) {
          return jsonRes(200, {
            timeZone: 'Asia/Kolkata',
            items: [
              {
                id: 'e1',
                summary: 'Lecture 1',
                start: { dateTime: '2026-12-25T10:00:00+05:30' },
                end: { dateTime: '2026-12-25T11:00:00+05:30' },
              },
            ],
            nextPageToken: 'page-2',
          });
        }
        assert.ok(url.includes('pageToken=page-2'));
        return jsonRes(200, {
          timeZone: 'Asia/Kolkata',
          items: [
            {
              id: 'e2',
              summary: 'Lab Session',
              start: { dateTime: '2026-12-25T14:00:00+05:30' },
              end: { dateTime: '2026-12-25T16:00:00+05:30' },
            },
          ],
        });
      },
    });

    const today = await h.service.getTodayEvents({
      timezone: 'Asia/Kolkata',
      limit: 10,
      now: new Date('2026-12-25T05:00:00Z'),
    });
    assert.equal(today.count, 2);
    assert.equal(today.date, '2026-12-25');
    assert.equal(today.truncated, false);
    assert.equal(pageCall, 2);

    // Empty calendar
    const emptyHarness = createHarness({
      calendarFetch: async () => jsonRes(200, { timeZone: 'UTC', items: [] }),
    });
    const empty = await emptyHarness.service.getTodayEvents({ timezone: 'UTC', limit: 10 });
    assert.equal(empty.count, 0);
    assert.deepEqual(empty.events, []);
    h.db.close();
    emptyHarness.db.close();
  });

  it('refreshes expired token and rejects revoked token', async () => {
    const h = createHarness({
      expiresAt: new Date(Date.now() - 5000).toISOString(),
      oauthFetch: async () => jsonRes(200, { access_token: 'refreshed-tok', expires_in: 3600 }),
      calendarFetch: async (_url, init) => {
        const auth = new Headers(init?.headers).get('Authorization');
        assert.equal(auth, 'Bearer refreshed-tok');
        return jsonRes(200, { items: [] });
      },
    });

    const res = await h.service.getUpcomingEvents({ days: 3, limit: 10 });
    assert.equal(res.days, 3);
    h.db.close();

    const revoked = createHarness({ status: 'revoked' });
    await assert.rejects(
      () => revoked.service.getTodayEvents({ limit: 10 }),
      (err: unknown) => err instanceof CalendarError && err.code === 'CALENDAR_OAUTH_TOKEN_REVOKED',
    );
    revoked.db.close();
  });

  it('validates custom ranges, limits, and timezones over HTTP without leaking tokens', async () => {
    const h = createHarness({
      calendarFetch: async () => jsonRes(200, { items: [] }),
    });
    const app = createApp({ calendarOAuth: h.oauth, calendarService: h.service });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          h.db.close();
          resolve();
        });
      });

    // from >= to rejected
    const badOrder = await fetch(
      `${baseUrl}/api/calendar/events?from=2026-12-26T10:00:00Z&to=2026-12-25T10:00:00Z`,
    );
    assert.equal(badOrder.status, 400);

    // range > 31 days rejected
    const tooWide = await fetch(
      `${baseUrl}/api/calendar/events?from=2026-10-01T00:00:00Z&to=2026-12-25T00:00:00Z`,
    );
    assert.equal(tooWide.status, 400);

    // invalid timezone rejected
    const badTz = await fetch(`${baseUrl}/api/calendar/events/today?timezone=Not/Real`);
    assert.equal(badTz.status, 400);

    // invalid days rejected
    const badDays = await fetch(`${baseUrl}/api/calendar/events/upcoming?days=99`);
    assert.equal(badDays.status, 400);

    // valid request succeeds and leaks no tokens
    const okRes = await fetch(`${baseUrl}/api/calendar/events/today?timezone=Asia/Kolkata`);
    const okText = await okRes.text();
    assert.equal(okRes.status, 200);
    assert.ok(!okText.includes('secret-cal-token'));
    assert.ok(!okText.includes('secret-cal-refresh'));
  });
});
