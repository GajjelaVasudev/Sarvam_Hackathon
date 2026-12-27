import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { RecommendationHistoryStore } from '../src/modules/recommendations/recommendation-history.store.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { FocusSessionError } from '../src/modules/sessions/focus-session.errors.js';
import { FocusSessionService } from '../src/modules/sessions/focus-session.service.js';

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

describe('FocusSessionService (deterministic clock & real SQLite)', () => {
  it('starts a valid task, transitions task to IN_PROGRESS, and updates recommendation history', () => {
    const clock = makeClock();
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const historyStore = new RecommendationHistoryStore(db);
    const service = new FocusSessionService(db, { nowFn: clock.now });

    const task = taskStore.create({
      title: 'Finish DBMS assignment',
      priority: 'HIGH',
      blocker: 'OVERWHELM',
      nextAction: 'Open question 1',
    });
    const rec = historyStore.record(task.id, 'rec-1').entry;

    const session = service.startSession({
      taskId: task.id,
      plannedMinutes: 30,
      recommendationHistoryId: rec.id,
    });

    assert.equal(session.focusStatus, 'ACTIVE');
    assert.equal(session.taskId, task.id);
    assert.equal(session.firstAction, 'Open question 1');
    assert.equal(session.blocker, 'OVERWHELM');
    assert.equal(session.plannedMinutes, 30);
    assert.equal(session.activeSeconds, 0);
    assert.equal(taskStore.get(task.id)?.status, 'IN_PROGRESS');
    assert.equal(historyStore.get(rec.id)?.outcome, 'STARTED');
    assert.equal(service.getActiveSession()?.id, session.id);
    db.close();
  });

  it('rejects completed tasks, missing tasks, and a second simultaneous active session', () => {
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const service = new FocusSessionService(db);

    const doneTask = taskStore.create({ title: 'Done task', status: 'DONE' });
    const t1 = taskStore.create({ title: 'Task 1' });
    const t2 = taskStore.create({ title: 'Task 2' });

    assert.throws(
      () => service.startSession({ taskId: doneTask.id }),
      (err: unknown) => err instanceof FocusSessionError && err.code === 'TASK_ALREADY_DONE',
    );
    assert.throws(
      () => service.startSession({ taskId: 'missing-id' }),
      (err: unknown) => err instanceof FocusSessionError && err.code === 'TASK_NOT_FOUND',
    );

    service.startSession({ taskId: t1.id });
    assert.throws(
      () => service.startSession({ taskId: t2.id }),
      (err: unknown) => err instanceof FocusSessionError && err.code === 'ACTIVE_SESSION_EXISTS',
    );
    db.close();
  });

  it('rolls back atomically when recommendation history ID does not exist', () => {
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const service = new FocusSessionService(db);
    const task = taskStore.create({ title: 'Rollback task', status: 'TODO' });

    assert.throws(
      () =>
        service.startSession({
          taskId: task.id,
          recommendationHistoryId: 'missing-rec-id',
        }),
      (err: unknown) => err instanceof FocusSessionError && err.code === 'RECOMMENDATION_NOT_FOUND',
    );

    assert.equal(taskStore.get(task.id)?.status, 'TODO');
    assert.equal(service.getActiveSession(), null);
    db.close();
  });

  it('excludes paused and interrupted time from active focus duration', () => {
    const clock = makeClock('2026-12-25T10:00:00.000Z');
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const service = new FocusSessionService(db, { nowFn: clock.now });
    const task = taskStore.create({ title: 'Study OS' });

    const s = service.startSession({ taskId: task.id });
    clock.advanceMinutes(10); // 600s active

    const paused = service.pauseSession(s.id);
    assert.equal(paused.focusStatus, 'PAUSED');
    assert.equal(paused.activeSeconds, 600);

    clock.advanceMinutes(20); // 20m paused — must NOT count!
    const resumed = service.resumeSession(s.id);
    assert.equal(resumed.focusStatus, 'ACTIVE');
    assert.equal(resumed.activeSeconds, 600);

    clock.advanceMinutes(5); // 300s active (total 900s)
    const interrupted = service.interruptSession(s.id, {
      reason: 'Phone call',
      remaining: 'Sections 3-4',
      nextAction: 'Read page 42',
    });
    assert.equal(interrupted.focusStatus, 'INTERRUPTED');
    assert.equal(interrupted.activeSeconds, 900);
    assert.equal(interrupted.remainingWork, 'Sections 3-4');
    assert.equal(interrupted.nextAction, 'Read page 42');
    assert.equal(taskStore.get(task.id)?.status, 'PARKED');

    clock.advanceMinutes(30); // 30m interrupted — must NOT count!
    service.resumeSession(s.id);
    assert.equal(taskStore.get(task.id)?.status, 'IN_PROGRESS');

    clock.advanceMinutes(15); // 900s active (total 1800s)
    const completed = service.completeSession(s.id, {
      summary: 'Finished OS notes',
      markTaskDone: true,
    });
    assert.equal(completed.alreadyCompleted, false);
    assert.equal(completed.session.focusStatus, 'COMPLETED');
    assert.equal(completed.session.activeSeconds, 1800);
    assert.equal(taskStore.get(task.id)?.status, 'DONE');

    // Completed session cannot be resumed or paused
    assert.throws(
      () => service.resumeSession(s.id),
      (err: unknown) => err instanceof FocusSessionError && err.code === 'INVALID_FOCUS_TRANSITION',
    );
    assert.throws(
      () => service.pauseSession(s.id),
      (err: unknown) => err instanceof FocusSessionError && err.code === 'INVALID_FOCUS_TRANSITION',
    );

    // Retry complete is idempotent
    const retryComplete = service.completeSession(s.id, { summary: 'Duplicate retry' });
    assert.equal(retryComplete.alreadyCompleted, true);
    assert.equal(retryComplete.session.activeSeconds, 1800);
    db.close();
  });

  it('persists progress & restart point across SQLite reopen and deduplicates progress retries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarvam-focus-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'focus.sqlite');

    const db1 = openDatabase(dbPath);
    const taskStore1 = new TaskStore(db1);
    const service1 = new FocusSessionService(db1);
    const task = taskStore1.create({ title: 'Project report' });
    const s = service1.startSession({ taskId: task.id });

    const p1 = service1.recordProgress(s.id, {
      completed: 'Drafted intro',
      remaining: 'Architecture section',
      nextAction: 'Sketch API diagram',
      notes: 'Good momentum',
      idempotencyKey: 'prog-1',
    });
    assert.equal(p1.duplicate, false);

    const pDup = service1.recordProgress(s.id, {
      completed: 'Drafted intro (retry)',
      idempotencyKey: 'prog-1',
    });
    assert.equal(pDup.duplicate, true);
    assert.equal(pDup.session.progress.length, 1);

    service1.interruptSession(s.id, { reason: 'Break' });
    db1.close();

    // Reopen fresh DB connection
    const db2 = openDatabase(dbPath);
    const service2 = new FocusSessionService(db2);
    const history = service2.getHistory(10);
    assert.equal(history.length, 1);
    assert.equal(history[0].focusStatus, 'INTERRUPTED');
    assert.equal(history[0].remainingWork, 'Architecture section');
    assert.equal(history[0].nextAction, 'Sketch API diagram');
    assert.equal(history[0].progress.length, 1);
    assert.equal(history[0].progress[0].notes, 'Good momentum');
    db2.close();
  });

  it('serves all focus session HTTP endpoints cleanly without colliding with :id', async () => {
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const task = taskStore.create({ title: 'HTTP focus task' });
    const focusSessionService = new FocusSessionService(db);

    const app = createApp({ focusSessionService });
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

    const activeEmpty = await fetch(`${baseUrl}/api/sessions/active`);
    assert.equal(activeEmpty.status, 200);
    assert.equal(((await activeEmpty.json()) as { data: unknown }).data, null);

    const startRes = await fetch(`${baseUrl}/api/sessions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: task.id, plannedMinutes: 25 }),
    });
    const started = (await startRes.json()) as { data: { id: string; focusStatus: string } };
    assert.equal(startRes.status, 201);
    assert.equal(started.data.focusStatus, 'ACTIVE');

    const activeNow = await fetch(`${baseUrl}/api/sessions/active`);
    assert.equal(
      ((await activeNow.json()) as { data: { id: string } }).data.id,
      started.data.id,
    );

    const pauseRes = await fetch(`${baseUrl}/api/sessions/${started.data.id}/pause`, {
      method: 'PATCH',
    });
    assert.equal(pauseRes.status, 200);

    const resumeRes = await fetch(`${baseUrl}/api/sessions/${started.data.id}/resume`, {
      method: 'PATCH',
    });
    assert.equal(resumeRes.status, 200);

    const histRes = await fetch(`${baseUrl}/api/sessions/history`);
    assert.equal(histRes.status, 200);
    assert.equal(((await histRes.json()) as { data: unknown[] }).data.length, 1);
  });
});
