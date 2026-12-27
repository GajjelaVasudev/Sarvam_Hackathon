import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import {
  calculateFreeSlots,
  mergeBusyIntervals,
} from '../src/modules/calendar/calendar.availability.js';
import { CalendarClient } from '../src/modules/calendar/calendar.client.js';
import { CalendarError } from '../src/modules/calendar/calendar.errors.js';
import { CalendarOAuthService } from '../src/modules/calendar/calendar.oauth.js';
import { CalendarService } from '../src/modules/calendar/calendar.service.js';
import { CalendarStore } from '../src/modules/calendar/calendar.store.js';
import {
  CALENDAR_OAUTH_SCOPES,
  type NormalizedCalendarEvent,
} from '../src/modules/calendar/calendar.types.js';
import { encryptSecret } from '../src/utils/crypto.js';

const FUTURE_DATE = '2026-12-26';
const FIXED_NOW = new Date('2026-12-25T05:00:00Z'); // 10:30 IST on 2026-12-25
const TEST_ENC_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

function timed(id: string, start: string, end: string, status = 'confirmed'): NormalizedCalendarEvent {
  return {
    id,
    summary: id,
    start,
    end,
    timeZone: 'Asia/Kolkata',
    isAllDay: false,
    status,
    isRecurring: false,
  };
}

function allDay(id: string, start: string, end: string): NormalizedCalendarEvent {
  return {
    id,
    summary: id,
    start,
    end,
    timeZone: 'Asia/Kolkata',
    isAllDay: true,
    status: 'confirmed',
    isRecurring: false,
  };
}

function baseInput(overrides: Partial<Parameters<typeof calculateFreeSlots>[0]> = {}) {
  return {
    events: [] as NormalizedCalendarEvent[],
    date: FUTURE_DATE,
    timeZone: 'Asia/Kolkata',
    workingStart: '09:00',
    workingEnd: '21:00',
    minMinutes: 15,
    bufferBefore: 5,
    bufferAfter: 5,
    now: FIXED_NOW,
    ...overrides,
  };
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('calculateFreeSlots (deterministic engine)', () => {
  it('1. empty calendar returns full working window', () => {
    const res = calculateFreeSlots(baseInput());
    assert.equal(res.complete, true);
    assert.equal(res.warning, null);
    assert.equal(res.slotCount, 1);
    assert.equal(res.totalAvailableMinutes, 720);
    assert.equal(res.freeSlots[0].localStart, '09:00');
    assert.equal(res.freeSlots[0].localEnd, '21:00');
  });

  it('2. one busy event applies before/after buffers correctly', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [timed('lec', '2026-12-26T10:00:00+05:30', '2026-12-26T11:00:00+05:30')],
      }),
    );
    assert.equal(res.slotCount, 2);
    assert.equal(res.freeSlots[0].localStart, '09:00');
    assert.equal(res.freeSlots[0].localEnd, '09:55');
    assert.equal(res.freeSlots[0].durationMinutes, 55);
    assert.equal(res.freeSlots[1].localStart, '11:05');
    assert.equal(res.freeSlots[1].localEnd, '21:00');
    assert.equal(res.freeSlots[1].durationMinutes, 595);
  });

  it('3. multiple non-overlapping events', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [
          timed('e1', '2026-12-26T10:00:00+05:30', '2026-12-26T11:00:00+05:30'),
          timed('e2', '2026-12-26T14:00:00+05:30', '2026-12-26T15:00:00+05:30'),
        ],
        bufferBefore: 0,
        bufferAfter: 0,
      }),
    );
    assert.equal(res.slotCount, 3);
    assert.equal(res.totalAvailableMinutes, 600);
  });

  it('4 & 5. overlapping and nested events merge without double-counting', () => {
    const merged = mergeBusyIntervals([
      { startMs: 100, endMs: 400 },
      { startMs: 200, endMs: 300 },
      { startMs: 350, endMs: 500 },
    ]);
    assert.deepEqual(merged, [{ startMs: 100, endMs: 500 }]);

    const res = calculateFreeSlots(
      baseInput({
        events: [
          timed('outer', '2026-12-26T10:00:00+05:30', '2026-12-26T13:00:00+05:30'),
          timed('nested', '2026-12-26T11:00:00+05:30', '2026-12-26T12:00:00+05:30'),
          timed('overlap', '2026-12-26T12:30:00+05:30', '2026-12-26T14:00:00+05:30'),
        ],
        bufferBefore: 0,
        bufferAfter: 0,
      }),
    );
    assert.equal(res.slotCount, 2);
    assert.equal(res.totalAvailableMinutes, 480); // 12h - 4h
  });

  it('6. back-to-back events leave no phantom gap', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [
          timed('b1', '2026-12-26T10:00:00+05:30', '2026-12-26T11:00:00+05:30'),
          timed('b2', '2026-12-26T11:00:00+05:30', '2026-12-26T12:00:00+05:30'),
        ],
        bufferBefore: 0,
        bufferAfter: 0,
      }),
    );
    assert.equal(res.slotCount, 2);
    assert.equal(res.totalAvailableMinutes, 600);
  });

  it('7. all-day event blocks the entire local day', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [allDay('holiday', '2026-12-26', '2026-12-27')],
      }),
    );
    assert.equal(res.slotCount, 0);
    assert.equal(res.totalAvailableMinutes, 0);
  });

  it('8 & 9. multi-day and midnight-crossing events block overlapping portions', () => {
    const multiDay = calculateFreeSlots(
      baseInput({
        events: [allDay('trip', '2026-12-25', '2026-12-28')],
      }),
    );
    assert.equal(multiDay.slotCount, 0);

    const midnight = calculateFreeSlots(
      baseInput({
        events: [timed('late', '2026-12-25T23:00:00+05:30', '2026-12-26T10:00:00+05:30')],
        bufferBefore: 0,
        bufferAfter: 0,
      }),
    );
    assert.equal(midnight.slotCount, 1);
    assert.equal(midnight.freeSlots[0].localStart, '10:00');
    assert.equal(midnight.freeSlots[0].localEnd, '21:00');
  });

  it('10 & 11. events outside and partially overlapping working hours', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [
          timed('early', '2026-12-26T06:00:00+05:30', '2026-12-26T08:00:00+05:30'),
          timed('edge', '2026-12-26T08:30:00+05:30', '2026-12-26T09:30:00+05:30'),
          timed('late', '2026-12-26T21:30:00+05:30', '2026-12-26T22:30:00+05:30'),
        ],
        bufferBefore: 0,
        bufferAfter: 0,
      }),
    );
    assert.equal(res.slotCount, 1);
    assert.equal(res.freeSlots[0].localStart, '09:30');
    assert.equal(res.freeSlots[0].localEnd, '21:00');
  });

  it('12 & 13. minimum duration filtering and cancelled/malformed events ignored', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [
          timed('e1', '2026-12-26T09:00:00+05:30', '2026-12-26T10:00:00+05:30'),
          // 20-min gap with 5+5 buffers becomes 10 min -> filtered out when minMinutes=15
          timed('e2', '2026-12-26T10:20:00+05:30', '2026-12-26T21:00:00+05:30'),
          timed('cancelled', '2026-12-26T09:00:00+05:30', '2026-12-26T21:00:00+05:30', 'cancelled'),
          timed('zero', '2026-12-26T15:00:00+05:30', '2026-12-26T15:00:00+05:30'),
        ],
        minMinutes: 15,
        bufferBefore: 5,
        bufferAfter: 5,
      }),
    );
    assert.equal(res.slotCount, 0);
    assert.equal(res.totalAvailableMinutes, 0);
  });

  it('14. excludes elapsed time when querying today', () => {
    // FIXED_NOW is 2026-12-25 10:30 IST
    const res = calculateFreeSlots(
      baseInput({
        date: '2026-12-25',
        bufferBefore: 0,
        bufferAfter: 0,
      }),
    );
    assert.equal(res.slotCount, 1);
    assert.equal(res.freeSlots[0].localStart, '10:30');
    assert.equal(res.freeSlots[0].localEnd, '21:00');
    assert.equal(res.totalAvailableMinutes, 630);
  });

  it('15. completely occupied day returns 0 slots', () => {
    const res = calculateFreeSlots(
      baseInput({
        events: [timed('all', '2026-12-26T09:00:00+05:30', '2026-12-26T21:00:00+05:30')],
      }),
    );
    assert.equal(res.slotCount, 0);
    assert.equal(res.totalAvailableMinutes, 0);
  });

  it('16 & 17. rejects past dates, identical working hours, and malformed times', () => {
    assert.throws(
      () => calculateFreeSlots(baseInput({ date: '2026-12-24' })),
      (err: unknown) => err instanceof CalendarError && err.code === 'BAD_REQUEST',
    );
    assert.throws(
      () => calculateFreeSlots(baseInput({ workingStart: '09:00', workingEnd: '09:00' })),
      (err: unknown) => err instanceof CalendarError && err.code === 'BAD_REQUEST',
    );
    assert.throws(
      () => calculateFreeSlots(baseInput({ workingStart: '25:00' })),
      (err: unknown) => err instanceof CalendarError && err.code === 'BAD_REQUEST',
    );
  });

  it('18. handles DST spring-forward (23h) and fall-back (25h) days accurately', () => {
    // Spring-forward: 2026-03-08 in America/New_York (00:00 -> 23:59 is 23h)
    const spring = calculateFreeSlots(
      baseInput({
        date: '2026-03-08',
        timeZone: 'America/New_York',
        workingStart: '00:00',
        workingEnd: '23:59',
        bufferBefore: 0,
        bufferAfter: 0,
        now: new Date('2026-03-01T12:00:00Z'),
      }),
    );
    assert.equal(spring.totalAvailableMinutes, 22 * 60 + 59); // 23h - 1m

    // Fall-back: 2026-11-01 in America/New_York (00:00 -> 23:59 is 25h)
    const fall = calculateFreeSlots(
      baseInput({
        date: '2026-11-01',
        timeZone: 'America/New_York',
        workingStart: '00:00',
        workingEnd: '23:59',
        bufferBefore: 0,
        bufferAfter: 0,
        now: new Date('2026-10-25T12:00:00Z'),
      }),
    );
    assert.equal(fall.totalAvailableMinutes, 24 * 60 + 59); // 25h - 1m
  });

  it('19. withholds free slots and sets warning when retrieval is truncated', () => {
    const res = calculateFreeSlots(
      baseInput({
        truncated: true,
        events: [timed('e1', '2026-12-26T10:00:00+05:30', '2026-12-26T11:00:00+05:30')],
      }),
    );
    assert.equal(res.complete, false);
    assert.ok(res.warning);
    assert.equal(res.slotCount, 0);
    assert.equal(res.totalAvailableMinutes, 0);
  });

  it('20. GET /api/calendar/free-slots validates query params and returns non-overlapping positive slots', async () => {
    const db = openDatabase(':memory:');
    const store = new CalendarStore(db);
    store.saveConnection({
      email: 'student@university.edu',
      scopes: [...CALENDAR_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('tok', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('ref', TEST_ENC_KEY),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'connected',
    });
    const oauth = new CalendarOAuthService({
      clientId: 'cid',
      clientSecret: 'csec',
      redirectUrl: 'http://localhost:3000/api/calendar/auth/callback',
      encryptionKey: TEST_ENC_KEY,
      store,
    });
    const futureDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date(Date.now() + 86_400_000));
    const client = new CalendarClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            items: [
              {
                id: 'm1',
                summary: 'Class',
                start: { dateTime: `${futureDate}T11:00:00+05:30` },
                end: { dateTime: `${futureDate}T12:00:00+05:30` },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    const service = new CalendarService(oauth, client);
    const app = createApp({ calendarOAuth: oauth, calendarService: service });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      });

    const badTz = await fetch(`${baseUrl}/api/calendar/free-slots?timezone=Invalid/TZ`);
    assert.equal(badTz.status, 400);

    const okRes = await fetch(
      `${baseUrl}/api/calendar/free-slots?date=${futureDate}&timezone=Asia/Kolkata&workingStart=09:00&workingEnd=14:00&minMinutes=15&bufferBefore=5&bufferAfter=5`,
    );
    const body = (await okRes.json()) as {
      success: boolean;
      data: { slotCount: number; totalAvailableMinutes: number; freeSlots: Array<{ durationMinutes: number; start: string; end: string }> };
    };
    assert.equal(okRes.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.slotCount, 2);
    for (let i = 0; i < body.data.freeSlots.length; i++) {
      assert.ok(body.data.freeSlots[i].durationMinutes > 0);
      if (i > 0) {
        assert.ok(
          Date.parse(body.data.freeSlots[i].start) >= Date.parse(body.data.freeSlots[i - 1].end),
        );
      }
    }
  });
});
