import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { CalendarClient } from '../src/modules/calendar/calendar.client.js';
import { CalendarOAuthService } from '../src/modules/calendar/calendar.oauth.js';
import { CalendarService } from '../src/modules/calendar/calendar.service.js';
import { CalendarStore } from '../src/modules/calendar/calendar.store.js';
import { RecommendationService } from '../src/modules/recommendations/recommendation.service.js';
import { TaskStepsStore } from '../src/modules/recommendations/task-steps.store.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { FocusSessionService } from '../src/modules/sessions/focus-session.service.js';
import { RestartContextService } from '../src/modules/sessions/restart-context.service.js';

let activeClose: (() => Promise<void>) | null = null;

afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

function makeClock(startIso = '2026-12-27T10:00:00.000Z') {
  let currentMs = Date.parse(startIso);
  return {
    now: () => new Date(currentMs),
    advanceMinutes: (mins: number) => {
      currentMs += mins * 60_000;
    },
  };
}

describe('Stage 1: Task steps & decoupled session/task lifecycle', () => {
  it('completing a focus session never auto-completes the parent task by default', () => {
    const clock = makeClock();
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const focus = new FocusSessionService(db, { nowFn: clock.now });
    const restart = new RestartContextService(db);

    const task = tasks.create({
      title: 'Complete college assignment',
      blocker: 'OVERWHELM',
      nextAction: 'Research the topic',
    });

    const s1 = focus.startSession({ taskId: task.id });
    clock.advanceMinutes(18);

    const done = focus.completeSession(s1.id, {
      summary: 'Finished background research notes',
      remaining: 'Outline, draft, and review',
      nextAction: 'Prepare the outline',
      markTaskDone: false,
    });

    assert.equal(done.session.focusStatus, 'COMPLETED');
    assert.equal(done.taskStatus, 'IN_PROGRESS');
    assert.equal(tasks.get(task.id)?.status, 'IN_PROGRESS');
    assert.equal(tasks.get(task.id)?.nextAction, 'Prepare the outline');

    // RestartContext MUST NOT claim the task is completed
    const ctx = restart.getSessionRestartContext(s1.id);
    assert.equal(ctx.task.status, 'IN_PROGRESS');
    assert.equal(ctx.suggestedNextAction, 'Prepare the outline');
    assert.equal(ctx.totalActiveSeconds, 18 * 60);
    assert.doesNotMatch(ctx.restartMessage, /is completed/i);
    db.close();
  });

  it('supports ordered task steps across multiple sessions before explicit task completion', () => {
    const clock = makeClock();
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const stepsStore = new TaskStepsStore(db);
    const focus = new FocusSessionService(db, { nowFn: clock.now });
    const restart = new RestartContextService(db);

    const task = tasks.create({ title: 'Complete college assignment' });
    const step1 = stepsStore.create(task.id, { title: 'Research the topic' });
    const step2 = stepsStore.create(task.id, { title: 'Prepare the outline' });
    stepsStore.create(task.id, { title: 'Write the assignment' });
    stepsStore.create(task.id, { title: 'Review and submit' });

    // Session 1: complete Research step only — parent task remains IN_PROGRESS
    const s1 = focus.startSession({ taskId: task.id, firstAction: step1.title });
    clock.advanceMinutes(20);
    const res1 = focus.completeSession(s1.id, {
      summary: 'Collected 4 sources',
      completedStepId: step1.id,
      markTaskDone: false,
    });

    assert.equal(res1.session.focusStatus, 'COMPLETED');
    assert.equal(res1.taskStatus, 'IN_PROGRESS');
    assert.equal(stepsStore.get(step1.id, task.id)?.isCompleted, true);
    assert.equal(res1.nextUnfinishedStep?.id, step2.id);
    assert.equal(res1.nextUnfinishedStep?.title, 'Prepare the outline');

    // Session 2: start another session for the SAME task
    const s2 = focus.startSession({ taskId: task.id });
    assert.equal(s2.firstAction, 'Prepare the outline');
    clock.advanceMinutes(15);

    const ctxAfterS2Pause = (() => {
      focus.pauseSession(s2.id);
      return restart.getTaskRestartContext(task.id);
    })();
    assert.equal(ctxAfterS2Pause.sessionCount, 2);
    assert.equal(ctxAfterS2Pause.totalActiveSeconds, 35 * 60);
    assert.equal(ctxAfterS2Pause.steps.length, 4);
    assert.equal(ctxAfterS2Pause.nextUnfinishedStep?.id, step2.id);
    assert.equal(ctxAfterS2Pause.completedWork.length, 1);

    // Explicit final completion
    const finalRes = focus.completeSession(s2.id, {
      summary: 'Finished outline and final submission',
      markTaskDone: true,
    });
    assert.equal(finalRes.taskStatus, 'DONE');
    assert.equal(tasks.get(task.id)?.status, 'DONE');
    assert.match(restart.getTaskRestartContext(task.id).restartMessage, /is completed/i);
    db.close();
  });

  it('serves /api/tasks/:id/steps CRUD and defaults POST /complete markTaskDone to false', async () => {
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const stepsStore = new TaskStepsStore(db);
    const calStore = new CalendarStore(db);
    const calOAuth = new CalendarOAuthService({
      clientId: '',
      clientSecret: '',
      redirectUrl: '',
      encryptionKey: '',
      store: calStore,
    });
    const recService = new RecommendationService(
      tasks,
      new CalendarService(calOAuth, new CalendarClient()),
    );
    const focus = new FocusSessionService(db);
    const restart = new RestartContextService(db);

    const app = createApp({
      recommendationService: recService,
      taskStepsStore: stepsStore,
      focusSessionService: focus,
      restartContextService: restart,
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const srv = app.listen(0, () => resolve(srv));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      });

    const task = tasks.create({ title: 'Multi-step report' });

    const createStepRes = await fetch(`${baseUrl}/api/tasks/${task.id}/steps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Draft outline' }),
    });
    assert.equal(createStepRes.status, 201);
    const createdStep = ((await createStepRes.json()) as { data: { id: string } }).data;

    const listRes = await fetch(`${baseUrl}/api/tasks/${task.id}/steps`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      data: { steps: Array<{ id: string }>; nextUnfinishedStep: { id: string } | null };
    };
    assert.equal(listJson.data.steps.length, 1);
    assert.equal(listJson.data.nextUnfinishedStep?.id, createdStep.id);

    // Start and complete session WITHOUT specifying markTaskDone
    const startRes = await fetch(`${baseUrl}/api/sessions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: task.id }),
    });
    assert.equal(startRes.status, 201);
    const sessionId = ((await startRes.json()) as { data: { id: string } }).data.id;

    const completeRes = await fetch(`${baseUrl}/api/sessions/${sessionId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: 'Started draft outline' }),
    });
    assert.equal(completeRes.status, 200);
    const completeJson = (await completeRes.json()) as {
      data: { taskStatus: string };
    };
    assert.equal(completeJson.data.taskStatus, 'IN_PROGRESS');
    assert.equal(tasks.get(task.id)?.status, 'IN_PROGRESS');
  });
});
