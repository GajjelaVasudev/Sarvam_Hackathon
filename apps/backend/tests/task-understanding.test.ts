import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { recommendTasks } from '../src/modules/recommendations/task-recommendation.engine.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { SaarasClient } from '../src/modules/saaras/saaras.client.js';
import { SaarasService } from '../src/modules/saaras/saaras.service.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamError } from '../src/modules/sarvam/sarvam.errors.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';
import { TaskUnderstandingService } from '../src/modules/tasks/task-understanding.service.js';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockSarvamDraft(draft: Record<string, unknown>) {
  return jsonRes(200, {
    id: 'm-task',
    model: 'sarvam-105b',
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: JSON.stringify(draft) },
        finish_reason: 'stop',
      },
    ],
  });
}

function createHarness(options: {
  sarvamFetch?: typeof fetch;
  saarasFetch?: typeof fetch;
}) {
  const db = openDatabase(':memory:');
  const taskStore = new TaskStore(db);
  const sarvamService = new SarvamService(
    new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      timeoutMs: 1000,
      fetchImpl: options.sarvamFetch,
    }),
  );
  const saarasService = new SaarasService(
    new SaarasClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: options.saarasFetch,
    }),
  );
  const service = new TaskUnderstandingService(sarvamService, saarasService, taskStore);
  return { db, taskStore, service };
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('TaskUnderstandingService (Sarvam 105B + Saaras v4, mocked)', () => {
  it('understands text task with relative date, duration, and does NOT persist before confirmation', async () => {
    let capturedPrompt = '';
    const h = createHarness({
      sarvamFetch: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
        capturedPrompt = body.messages[0].content;
        return mockSarvamDraft({
          title: 'Finish DBMS assignment',
          description: 'Eight questions remaining',
          dueAt: '2026-12-26T23:59:00+05:30',
          estimatedMinutes: null,
          priority: 'HIGH',
          blocker: 'OTHER',
          firstAction: 'Open the DBMS assignment sheet and read question 1.',
          confidence: 0.9,
          uncertainties: ['Duration was not specified'],
        });
      },
    });

    const res = await h.service.understandText({
      text: 'I need to finish my DBMS assignment by tomorrow. It has eight questions.',
      timezone: 'Asia/Kolkata',
      now: new Date('2026-12-25T05:00:00Z'),
    });

    assert.ok(capturedPrompt.includes('2026-12-25'));
    assert.ok(capturedPrompt.includes('Asia/Kolkata'));
    assert.equal(res.source, 'text');
    assert.equal(res.persisted, false);
    assert.equal(res.draft.title, 'Finish DBMS assignment');
    assert.equal(res.draft.estimatedMinutes, null);
    assert.equal(h.taskStore.list().length, 0); // NOT persisted!
    h.db.close();
  });

  it('transcribes voice input via Saaras and runs the same understanding pipeline', async () => {
    const h = createHarness({
      saarasFetch: async () =>
        jsonRes(200, {
          request_id: 'sr-1',
          transcript: 'I need to study operating systems for two hours.',
          language_code: 'en-IN',
          language_probability: 0.98,
        }),
      sarvamFetch: async () =>
        mockSarvamDraft({
          title: 'Study operating systems',
          description: null,
          dueAt: null,
          estimatedMinutes: 120,
          priority: 'MEDIUM',
          blocker: 'OTHER',
          firstAction: 'Open your operating systems lecture notes on chapter 1.',
          confidence: 0.92,
          uncertainties: ['No deadline specified'],
        }),
    });

    const res = await h.service.understandVoice({
      audioBuffer: Buffer.from('fake-wav'),
      mimeType: 'audio/wav',
      filename: 'note.wav',
      timezone: 'Asia/Kolkata',
      now: new Date('2026-12-25T05:00:00Z'),
    });

    assert.equal(res.source, 'voice');
    assert.equal(res.persisted, false);
    assert.equal(res.transcript, 'I need to study operating systems for two hours.');
    assert.equal(res.languageCode, 'en-IN');
    assert.equal(res.draft.estimatedMinutes, 120);
    assert.equal(res.draft.dueAt, null);
    assert.equal(h.taskStore.list().length, 0);
    h.db.close();
  });

  it('preserves uncertainty and blocker extraction for vague descriptions', async () => {
    const h = createHarness({
      sarvamFetch: async () =>
        mockSarvamDraft({
          title: 'Prepare for DSA exam',
          description: null,
          dueAt: null,
          estimatedMinutes: null,
          priority: 'MEDIUM',
          blocker: 'UNCERTAINTY',
          firstAction: 'You got this! Believe in yourself!', // fails quality guardrail -> replaced by fallback
          confidence: 0.7,
          uncertainties: ['"Next week" is not an exact deadline', 'Duration not specified'],
        }),
    });

    const res = await h.service.understandText({
      text: "I have to prepare for my DSA exam next week, but I don't know where to start.",
    });

    assert.equal(res.draft.dueAt, null);
    assert.equal(res.draft.blocker, 'UNCERTAINTY');
    assert.ok(res.draft.uncertainties.length >= 1);
    assert.ok(!/believe in yourself/i.test(res.draft.firstAction ?? ''));
    h.db.close();
  });

  it('handles malformed AI responses, timeouts, and provider failures explicitly', async () => {
    const badJson = createHarness({
      sarvamFetch: async () =>
        jsonRes(200, {
          id: 'm1',
          model: 'sarvam-105b',
          choices: [{ index: 0, message: { role: 'assistant', content: 'not json' }, finish_reason: 'stop' }],
        }),
    });
    await assert.rejects(
      () => badJson.service.understandText({ text: 'Write report' }),
      (err: unknown) => err instanceof SarvamError && err.code === 'INVALID_MODEL_RESPONSE',
    );
    badJson.db.close();

    const timeout = createHarness({
      sarvamFetch: async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      },
    });
    await assert.rejects(
      () => timeout.service.understandText({ text: 'Write report' }),
      (err: unknown) => err instanceof SarvamError && err.code === 'TIMEOUT',
    );
    timeout.db.close();

    const outage = createHarness({
      sarvamFetch: async () => jsonRes(503, { error: { message: 'Down' } }),
    });
    await assert.rejects(
      () => outage.service.understandText({ text: 'Write report' }),
      (err: unknown) => err instanceof SarvamError && err.code === 'PROVIDER_ERROR',
    );
    outage.db.close();
  });

  it('rejects invalid audio format and empty transcripts', async () => {
    const h = createHarness({
      saarasFetch: async () =>
        jsonRes(200, { request_id: 's1', transcript: 'a', language_code: 'en-IN' }),
    });

    await assert.rejects(
      () =>
        h.service.understandVoice({
          audioBuffer: Buffer.from('123'),
          mimeType: 'application/pdf',
        }),
      (err: unknown) => err instanceof SarvamError && err.httpStatus === 415,
    );

    await assert.rejects(
      () =>
        h.service.understandVoice({
          audioBuffer: Buffer.from('123'),
          mimeType: 'audio/wav',
        }),
      (err: unknown) => err instanceof SarvamError && err.httpStatus === 422,
    );
    h.db.close();
  });

  it('supports user edits before confirmation, idempotent retry, and recommendation compatibility', async () => {
    const h = createHarness({
      sarvamFetch: async () =>
        mockSarvamDraft({
          title: 'Complete mini project report',
          description: null,
          dueAt: null,
          estimatedMinutes: null,
          priority: 'MEDIUM',
          blocker: 'OVERWHELM',
          firstAction: 'Open the report file and write the heading.',
          confidence: 0.85,
          uncertainties: ['No deadline', 'No duration'],
        }),
    });

    const app = createApp({ taskUnderstandingService: h.service });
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

    // Invalid base64 audio rejected at HTTP boundary
    const badAudio = await fetch(`${baseUrl}/api/tasks/understand/voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: '!!!invalid!!!', mimeType: 'audio/wav' }),
    });
    assert.equal(badAudio.status, 400);

    // Understand text -> still 0 rows in DB
    const draftRes = await fetch(`${baseUrl}/api/tasks/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: "Remind me to complete my mini project report. I'm feeling overwhelmed.",
      }),
    });
    assert.equal(draftRes.status, 200);
    assert.equal(h.taskStore.list().length, 0);

    // User edits & confirms with idempotencyKey
    const confirmBody = {
      title: 'Mini project final report',
      description: 'Add architecture diagram',
      estimatedMinutes: 45,
      priority: 'HIGH',
      dueAt: '2026-12-27T18:00:00+05:30',
      blocker: 'OVERWHELM',
      nextAction: 'Open the report doc and paste the system diagram.',
      idempotencyKey: 'confirm-key-1',
    };
    const c1 = await fetch(`${baseUrl}/api/tasks/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(confirmBody),
    });
    const c1Json = (await c1.json()) as {
      success: boolean;
      data: { replayed: boolean; task: { id: string; title: string } };
    };
    assert.equal(c1.status, 201);
    assert.equal(c1Json.data.replayed, false);
    assert.equal(h.taskStore.list().length, 1);

    // Retry confirmation with same idempotencyKey -> returns existing task, no duplicate!
    const c2 = await fetch(`${baseUrl}/api/tasks/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(confirmBody),
    });
    const c2Json = (await c2.json()) as {
      success: boolean;
      data: { replayed: boolean; task: { id: string } };
    };
    assert.equal(c2.status, 200);
    assert.equal(c2Json.data.replayed, true);
    assert.equal(c2Json.data.task.id, c1Json.data.task.id);
    assert.equal(h.taskStore.list().length, 1);

    // Confirm compatibility with deterministic recommendation engine
    const rec = recommendTasks({
      tasks: h.taskStore.list(),
      freeSlots: [
        {
          start: '2026-12-26T04:00:00.000Z',
          end: '2026-12-26T05:00:00.000Z',
          durationMinutes: 60,
          localStart: '09:30',
          localEnd: '10:30',
        },
      ],
      currentBlocker: 'OVERWHELM',
      now: new Date('2026-12-25T05:00:00Z'),
    });
    assert.equal(rec.recommended?.task.id, c1Json.data.task.id);
  });
});
