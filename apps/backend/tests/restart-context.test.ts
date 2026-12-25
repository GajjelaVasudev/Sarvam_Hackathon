import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { RecommendationService } from '../src/modules/recommendations/recommendation.service.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { CalendarClient } from '../src/modules/calendar/calendar.client.js';
import { CalendarOAuthService } from '../src/modules/calendar/calendar.oauth.js';
import { CalendarService } from '../src/modules/calendar/calendar.service.js';
import { CalendarStore } from '../src/modules/calendar/calendar.store.js';
import { FocusSessionService } from '../src/modules/sessions/focus-session.service.js';
import { RestartContextService } from '../src/modules/sessions/restart-context.service.js';

const tempDirs: string[] = [];
let activeClose: (() => Promise<void>) | null = null;

afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeClock(startIso = '2026-12-25T10:00:00.000Z') {
  let currentMs = Date.parse(startIso);
  return {
    now: () => new Date(currentMs),
    advanceMinutes: (mins: number) => {
      currentMs += mins * 60_000;
    },
  };
}

describe('RestartContextService (deterministic & persisted)', () => {
  it('builds restart context after interruption with preserved progress and blocker guidance', () => {
    const clock = makeClock();
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const focus = new FocusSessionService(db, { nowFn: clock.now });
    const restart = new RestartContextService(db);

    const task = taskStore.create({
      title: 'Finish DBMS assignment',
      description: 'Normalization problems',
      blocker: 'OVERWHELM',
      nextAction: 'Read problem 1',
    });

    const s = focus.startSession({ taskId: task.id });
    clock.advanceMinutes(12);
    focus.recordProgress(s.id, {
      completed: 'Finished problems 1 and 2',
      remaining: 'Problems 3 to 8',
      nextAction: 'Open problem 3 and write the functional dependencies',
    });
    focus.interruptSession(s.id, { reason: 'Lab class started' });

    const ctx = restart.getSessionRestartContext(s.id);
    assert.equal(ctx.lastSessionStatus, 'INTERRUPTED');
    assert.equal(ctx.totalActiveSeconds, 720);
    assert.equal(ctx.completedWork.length, 1);
    assert.equal(ctx.remainingWork, 'Problems 3 to 8');
    assert.equal(
      ctx.suggestedNextAction,
      'Open problem 3 and write the functional dependencies',
    );
    assert.equal(ctx.needsNextActionPrompt, false);
    assert.equal(ctx.lastInterruption?.type, 'INTERRUPTED');
    assert.equal(ctx.lastInterruption?.reason, 'Lab class started');
    assert.equal(ctx.intervention.strategy, 'SMALLER_STEP');
    assert.match(ctx.restartMessage, /12 minutes/);
    db.close();
  });

  it('accumulates focus time across multiple sessions and excludes paused time', () => {
    const clock = makeClock();
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const focus = new FocusSessionService(db, { nowFn: clock.now });
    const restart = new RestartContextService(db);

    const task = taskStore.create({ title: 'Study OS', blocker: 'LOW_ENERGY' });

    // Session 1: 10 min active, 20 min paused, interrupted
    const s1 = focus.startSession({ taskId: task.id });
    clock.advanceMinutes(10);
    focus.pauseSession(s1.id);
    clock.advanceMinutes(20); // paused — excluded
    focus.recordProgress(s1.id, {
      completed: 'Read chapter 1',
      remaining: 'Chapters 2-3',
      nextAction: 'Skim chapter 2 headings',
    });
    focus.interruptSession(s1.id, { reason: 'Tired' });

    // Session 2: 15 min active, paused
    const s2 = focus.startSession({ taskId: task.id });
    clock.advanceMinutes(15);
    focus.pauseSession(s2.id);

    const ctx = restart.getTaskRestartContext(task.id);
    assert.equal(ctx.sessionCount, 2);
    assert.equal(ctx.totalActiveSeconds, 25 * 60); // 10m + 15m (NOT 45m)
    assert.equal(ctx.lastSessionActiveSeconds, 15 * 60);
    assert.equal(ctx.lastSessionStatus, 'PAUSED');
    assert.equal(ctx.lastInterruption?.type, 'PAUSED');
    assert.equal(ctx.suggestedNextAction, 'Skim chapter 2 headings');
    assert.equal(ctx.intervention.strategy, 'SHORT_INTERVAL');
    db.close();
  });

  it('handles missing progress, missing next action, and completed tasks honestly', () => {
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const focus = new FocusSessionService(db);
    const restart = new RestartContextService(db);

    // Task with no sessions, no progress, no nextAction
    const emptyTask = taskStore.create({ title: 'Read article', blocker: 'UNCERTAINTY' });
    const emptyCtx = restart.getTaskRestartContext(emptyTask.id);
    assert.equal(emptyCtx.sessionCount, 0);
    assert.equal(emptyCtx.completedWork.length, 0);
    assert.equal(emptyCtx.suggestedNextAction, null);
    assert.equal(emptyCtx.needsNextActionPrompt, true);
    assert.equal(emptyCtx.intervention.strategy, 'CLARIFY_STEP');
    assert.match(emptyCtx.restartMessage, /What small step/i);

    // Completed task
    const doneTask = taskStore.create({ title: 'Submit lab', status: 'DONE' });
    const doneCtx = restart.getTaskRestartContext(doneTask.id);
    assert.equal(doneCtx.suggestedNextAction, null);
    assert.equal(doneCtx.needsNextActionPrompt, false);
    assert.match(doneCtx.restartMessage, /completed/i);

    // Blocker-aware guidance for DISTRACTION & FEAR_PERFECTIONISM
    const distTask = taskStore.create({ title: 'Code module', blocker: 'DISTRACTION' });
    assert.equal(restart.getTaskRestartContext(distTask.id).intervention.strategy, 'REFOCUS_ANCHOR');
    const fearTask = taskStore.create({ title: 'Draft essay', blocker: 'FEAR_PERFECTIONISM' });
    assert.equal(restart.getTaskRestartContext(fearTask.id).intervention.strategy, 'ROUGH_ATTEMPT');

    focus.startSession({ taskId: distTask.id });
    db.close();
  });

  it('persists restart context across DB reopen and serves both HTTP endpoints', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarvam-restart-ctx-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'ctx.sqlite');

    const db1 = openDatabase(dbPath);
    const taskStore1 = new TaskStore(db1);
    const focus1 = new FocusSessionService(db1);
    const task = taskStore1.create({ title: 'Mini project report', blocker: 'OVERWHELM' });
    const s = focus1.startSession({ taskId: task.id });
    focus1.recordProgress(s.id, {
      completed: 'Added intro',
      remaining: 'Conclusion',
      nextAction: 'Write 3 bullet points for conclusion',
    });
    focus1.interruptSession(s.id, { reason: 'Dinner' });
    db1.close();

    // Reopen fresh DB & serve HTTP endpoints
    const db2 = openDatabase(dbPath);
    const calStore = new CalendarStore(db2);
    const calOAuth = new CalendarOAuthService({
      clientId: '',
      clientSecret: '',
      redirectUrl: '',
      encryptionKey: '',
      store: calStore,
    });
    const recService = new RecommendationService(
      new TaskStore(db2),
      new CalendarService(calOAuth, new CalendarClient()),
    );
    const focus2 = new FocusSessionService(db2);
    const restart2 = new RestartContextService(db2);

    const app = createApp({
      recommendationService: recService,
      focusSessionService: focus2,
      restartContextService: restart2,
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const srv = app.listen(0, () => resolve(srv));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          db2.close();
          resolve();
        });
      });

    const bySession = await fetch(`${baseUrl}/api/sessions/${s.id}/restart-context`);
    const bySessionJson = (await bySession.json()) as {
      success: boolean;
      data: { suggestedNextAction: string; remainingWork: string };
    };
    assert.equal(bySession.status, 200);
    assert.equal(bySessionJson.data.suggestedNextAction, 'Write 3 bullet points for conclusion');
    assert.equal(bySessionJson.data.remainingWork, 'Conclusion');

    const byTask = await fetch(`${baseUrl}/api/tasks/${task.id}/restart-context`);
    const byTaskJson = (await byTask.json()) as {
      success: boolean;
      data: { taskId: string; sessionId: string };
    };
    assert.equal(byTask.status, 200);
    assert.equal(byTaskJson.data.taskId, task.id);
    assert.equal(byTaskJson.data.sessionId, s.id);
  });
});
