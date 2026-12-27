import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import type { FreeSlot } from '../src/modules/calendar/calendar.availability.js';
import { CalendarClient } from '../src/modules/calendar/calendar.client.js';
import { CalendarOAuthService } from '../src/modules/calendar/calendar.oauth.js';
import { CalendarService } from '../src/modules/calendar/calendar.service.js';
import { CalendarStore } from '../src/modules/calendar/calendar.store.js';
import { CALENDAR_OAUTH_SCOPES } from '../src/modules/calendar/calendar.types.js';
import { RecommendationService } from '../src/modules/recommendations/recommendation.service.js';
import { recommendTasks } from '../src/modules/recommendations/task-recommendation.engine.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import type { TaskRecord } from '../src/modules/recommendations/task.types.js';
import { encryptSecret } from '../src/utils/crypto.js';

const NOW = new Date('2026-12-25T05:00:00Z');
const TEST_ENC_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

function makeTask(overrides: Partial<TaskRecord> & { id: string; title: string }): TaskRecord {
  return {
    sessionId: null,
    description: null,
    estimatedMinutes: 30,
    priority: 'MEDIUM',
    dueAt: null,
    status: 'TODO',
    blocker: null,
    nextAction: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeSlot(id: string, durationMinutes: number, startHour = 10): FreeSlot {
  const start = new Date(Date.UTC(2026, 11, 26, startHour, 0, 0));
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    durationMinutes,
    localStart: `${String(startHour).padStart(2, '0')}:00`,
    localEnd: `${String(startHour + Math.floor(durationMinutes / 60)).padStart(2, '0')}:${String(durationMinutes % 60).padStart(2, '0')}`,
  };
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('recommendTasks (deterministic engine)', () => {
  it('ranks urgent and overdue tasks above non-urgent tasks and never recommends DONE tasks', () => {
    const res = recommendTasks({
      tasks: [
        makeTask({
          id: 't-done',
          title: 'Completed exam prep',
          priority: 'CRITICAL',
          dueAt: '2026-12-24T12:00:00Z',
          status: 'DONE',
        }),
        makeTask({
          id: 't-later',
          title: 'Optional reading',
          priority: 'LOW',
          dueAt: '2027-01-20T12:00:00Z',
        }),
        makeTask({
          id: 't-overdue',
          title: 'Overdue lab report',
          priority: 'HIGH',
          dueAt: '2026-12-24T12:00:00Z',
        }),
        makeTask({
          id: 't-soon',
          title: 'Quiz tomorrow',
          priority: 'MEDIUM',
          dueAt: '2026-12-26T00:00:00Z',
        }),
      ],
      freeSlots: [makeSlot('s1', 45)],
      now: NOW,
    });

    assert.equal(res.recommended?.task.id, 't-overdue');
    assert.ok(res.recommended?.reasons.some((r) => /overdue/i.test(r)));
    assert.ok(!res.alternatives.some((a) => a.task.id === 't-done'));
    assert.equal(res.alternatives[0].task.id, 't-soon');
  });

  it('prefers higher priority when urgency and fit are equal', () => {
    const res = recommendTasks({
      tasks: [
        makeTask({ id: 'low', title: 'Low task', priority: 'LOW', estimatedMinutes: 30 }),
        makeTask({ id: 'high', title: 'High task', priority: 'HIGH', estimatedMinutes: 30 }),
      ],
      freeSlots: [makeSlot('s1', 40)],
      now: NOW,
    });
    assert.equal(res.recommended?.task.id, 'high');
  });

  it('skips tasks that exceed slot duration unless an explicit nextAction is defined', () => {
    const res = recommendTasks({
      tasks: [
        makeTask({ id: 'long-no-step', title: 'Big essay', estimatedMinutes: 120, nextAction: null }),
        makeTask({
          id: 'long-with-step',
          title: 'Big project',
          estimatedMinutes: 120,
          nextAction: 'Open project repo and list the top two tasks.',
        }),
      ],
      freeSlots: [makeSlot('s1', 25)],
      now: NOW,
    });

    assert.equal(res.recommended?.task.id, 'long-with-step');
    assert.equal(res.recommended?.fitType, 'STARTER_ACTION');
    assert.equal(res.alternatives.length, 0);
  });

  it('handles missing estimated duration and missing deadline safely without inventing values', () => {
    const res = recommendTasks({
      tasks: [
        makeTask({ id: 'no-meta', title: 'Organize notes', estimatedMinutes: null, dueAt: null }),
      ],
      freeSlots: [makeSlot('s1', 30)],
      now: NOW,
    });

    assert.equal(res.recommended?.task.id, 'no-meta');
    assert.equal(res.recommended?.fitType, 'UNKNOWN_DURATION');
    assert.equal(res.recommended?.task.estimatedMinutes, null);
    assert.equal(res.recommended?.task.dueAt, null);
  });

  it('boosts in-progress work, adapts to user blocker, and avoids repeating recent task', () => {
    const inProg = recommendTasks({
      tasks: [
        makeTask({ id: 'todo', title: 'Fresh task', status: 'TODO', estimatedMinutes: 30 }),
        makeTask({ id: 'wip', title: 'Half-done task', status: 'IN_PROGRESS', estimatedMinutes: 30 }),
      ],
      freeSlots: [makeSlot('s1', 40)],
      now: NOW,
    });
    assert.equal(inProg.recommended?.task.id, 'wip');

    const lowEnergy = recommendTasks({
      tasks: [
        makeTask({ id: 'heavy', title: 'Deep proof', estimatedMinutes: 90, nextAction: 'Read lemma 1' }),
        makeTask({ id: 'light', title: 'Quick flashcards', estimatedMinutes: 15 }),
      ],
      freeSlots: [makeSlot('s1', 120)],
      currentBlocker: 'LOW_ENERGY',
      now: NOW,
    });
    assert.equal(lowEnergy.recommended?.task.id, 'light');

    const repeatAvoided = recommendTasks({
      tasks: [
        makeTask({ id: 'a', title: 'Task A', priority: 'MEDIUM', estimatedMinutes: 30 }),
        makeTask({ id: 'b', title: 'Task B', priority: 'MEDIUM', estimatedMinutes: 30 }),
      ],
      freeSlots: [makeSlot('s1', 40)],
      recentlyRecommendedIds: ['a'],
      now: NOW,
    });
    assert.equal(repeatAvoided.recommended?.task.id, 'b');
  });

  it('returns null recommendation with helpful message when empty, no slots, or nothing fits', () => {
    const empty = recommendTasks({ tasks: [], freeSlots: [makeSlot('s1', 30)], now: NOW });
    assert.equal(empty.recommended, null);
    assert.match(empty.message, /Add a task/i);

    const noSlots = recommendTasks({
      tasks: [makeTask({ id: 't1', title: 'Task' })],
      freeSlots: [],
      now: NOW,
    });
    assert.equal(noSlots.recommended, null);

    const noFit = recommendTasks({
      tasks: [makeTask({ id: 't2', title: 'Long task', estimatedMinutes: 90, nextAction: null })],
      freeSlots: [makeSlot('s1', 20)],
      now: NOW,
    });
    assert.equal(noFit.recommended, null);
    assert.match(noFit.message, /smaller next action|shorter task/i);
  });

  it('selects best-fitting slot among multiple slots and is deterministic across runs', () => {
    const input = {
      tasks: [
        makeTask({ id: 't1', title: 'Essay draft', estimatedMinutes: 60, priority: 'HIGH' as const }),
        makeTask({ id: 't2', title: 'Email prof', estimatedMinutes: 20, priority: 'MEDIUM' as const }),
      ],
      freeSlots: [makeSlot('s1', 25, 9), makeSlot('s2', 90, 14)],
      now: NOW,
    };
    const r1 = recommendTasks(input);
    const r2 = recommendTasks(input);
    assert.deepEqual(r1, r2);
    assert.equal(r1.recommended?.task.id, 't1');
    assert.equal(r1.recommended?.slot.localStart, '14:00');
  });
});

describe('Tasks & POST /api/calendar/recommendations HTTP integration', () => {
  it('creates tasks in SQLite and recommends the best task using CalendarService', async () => {
    const db = openDatabase(':memory:');
    const calStore = new CalendarStore(db);
    calStore.saveConnection({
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
      store: calStore,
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
                id: 'busy-1',
                summary: 'Lecture',
                start: { dateTime: `${futureDate}T10:00:00+05:30` },
                end: { dateTime: `${futureDate}T12:00:00+05:30` },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    const calendarService = new CalendarService(oauth, client);
    const recommendationService = new RecommendationService(new TaskStore(db), calendarService);

    const app = createApp({
      calendarOAuth: oauth,
      calendarService,
      recommendationService,
    });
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

    const createRes = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Finish DBMS assignment',
        estimatedMinutes: 30,
        priority: 'HIGH',
        dueAt: `${futureDate}T18:00:00+05:30`,
        nextAction: 'Answer the first two normalization questions.',
      }),
    });
    assert.equal(createRes.status, 201);

    const recRes = await fetch(`${baseUrl}/api/calendar/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: futureDate,
        timezone: 'Asia/Kolkata',
        workingStart: '09:00',
        workingEnd: '15:00',
        currentBlocker: 'OVERWHELM',
      }),
    });
    const recBody = (await recRes.json()) as {
      success: boolean;
      data: {
        recommended: {
          task: { title: string };
          suggestedFirstAction: string;
          reasons: string[];
        };
      };
    };
    assert.equal(recRes.status, 200);
    assert.equal(recBody.data.recommended.task.title, 'Finish DBMS assignment');
    assert.equal(
      recBody.data.recommended.suggestedFirstAction,
      'Answer the first two normalization questions.',
    );
  });
});
