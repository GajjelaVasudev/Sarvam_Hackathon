import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { openDatabase } from '../src/db/database.js';
import { TaskStepsStore } from '../src/modules/recommendations/task-steps.store.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { SarvamError } from '../src/modules/sarvam/sarvam.errors.js';
import type { SarvamService } from '../src/modules/sarvam/sarvam.service.js';
import { FocusSessionService } from '../src/modules/sessions/focus-session.service.js';
import { RestartContextService } from '../src/modules/sessions/restart-context.service.js';
import { NextStepService } from '../src/modules/tasks/next-step.service.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeMockSarvam(handler: (userPrompt: string) => string | Promise<string>): SarvamService {
  return {
    async generateCompletion(req: { messages: Array<{ role: string; content: string }> }) {
      const userMsg = req.messages.find((m) => m.role === 'user')?.content ?? '';
      const content = await handler(userMsg);
      return {
        content,
        model: 'sarvam-105b',
        finishReason: 'stop',
        reasoningContent: null,
        usage: null,
        latencyMs: 5,
      };
    },
  } as unknown as SarvamService;
}

describe('Stage 2: Multi-session intelligent next-step progression', () => {
  it('generates a distinct next working target from actual Session 1 results under the same parent task', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarvam-next-step-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'progress.sqlite');

    const db = openDatabase(dbPath);
    const tasks = new TaskStore(db);
    const steps = new TaskStepsStore(db);
    const focus = new FocusSessionService(db);
    const restart = new RestartContextService(db);

    let sarvamCalls = 0;
    const mockSarvam = makeMockSarvam((userPrompt) => {
      sarvamCalls++;
      assert.match(userPrompt, /DBMS architecture/);
      assert.match(userPrompt, /ER model/);
      return JSON.stringify({
        status: 'NEXT_STEP',
        stepTitle: 'Study DBMS architecture and three-schema design',
        actionDescription:
          'Open your DBMS textbook to the architecture chapter, read the three-schema diagram, and write 5 bullet notes.',
        expectedOutcome: 'Short notes explaining external, conceptual, and internal levels.',
        suggestedMinutes: 25,
        reason: 'First topic from your recorded list of five DBMS topics.',
        clarificationQuestion: null,
      });
    });

    const nextStepService = new NextStepService(db, mockSarvam);

    // Parent task + initial Step 1
    const task = tasks.create({
      title: 'Study DBMS for placements',
      blocker: 'OVERWHELM',
    });
    const step1 = steps.create(task.id, {
      title: 'List five important DBMS topics',
    });

    // Session 1 starts -> step1 becomes IN_PROGRESS
    const s1 = focus.startSession({ taskId: task.id, stepId: step1.id });
    assert.equal(s1.stepId, step1.id);
    assert.equal(steps.get(step1.id, task.id)?.status, 'IN_PROGRESS');

    // Session 1 completes with step1 confirmed DONE, parent task stays IN_PROGRESS
    const done1 = focus.completeSession(s1.id, {
      summary: '1. DBMS architecture, 2. ER model, 3. Normalization, 4. Transactions, 5. SQL',
      completedStepId: step1.id,
      markTaskDone: false,
    });
    assert.equal(done1.session.focusStatus, 'COMPLETED');
    assert.equal(done1.taskStatus, 'IN_PROGRESS');
    assert.equal(steps.get(step1.id, task.id)?.status, 'DONE');
    assert.equal(steps.get(step1.id, task.id)?.isCompleted, true);

    // Generate next step with idempotency key
    const gen1 = await nextStepService.generateNextStep(task.id, {
      sessionId: s1.id,
      idempotencyKey: 'next_after_s1',
    });
    assert.equal(sarvamCalls, 1);
    assert.equal(gen1.reused, false);
    assert.equal(gen1.source, 'sarvam');
    assert.equal(gen1.needsClarification, false);
    assert.ok(gen1.step);
    assert.equal(gen1.step.taskId, task.id);
    assert.notEqual(gen1.step.title, step1.title);
    assert.equal(tasks.get(task.id)?.status, 'IN_PROGRESS');

    // Repeated API request with same idempotencyKey MUST NOT call Sarvam or duplicate step
    const genRetry = await nextStepService.generateNextStep(task.id, {
      sessionId: s1.id,
      idempotencyKey: 'next_after_s1',
    });
    assert.equal(sarvamCalls, 1);
    assert.equal(genRetry.reused, true);
    assert.equal(genRetry.source, 'idempotency');
    assert.equal(genRetry.step?.id, gen1.step.id);

    // Calling without forceGenerate reuses existing unfinished step (saves credits!)
    const genReuse = await nextStepService.generateNextStep(task.id, {});
    assert.equal(sarvamCalls, 1);
    assert.equal(genReuse.reused, true);
    assert.equal(genReuse.source, 'existing_step');
    assert.equal(genReuse.step?.id, gen1.step.id);

    // Start Session 2 under the SAME parent task -> picks up the newly generated step
    const s2 = focus.startSession({ taskId: task.id });
    assert.equal(s2.stepId, gen1.step.id);
    assert.match(s2.firstAction ?? '', /three-schema/i);
    assert.equal(steps.get(gen1.step.id, task.id)?.status, 'IN_PROGRESS');

    // Simulate app/backend restart and verify everything persisted intact
    db.close();
    const db2 = openDatabase(dbPath);
    const restart2 = new RestartContextService(db2);
    const ctx2 = restart2.getTaskRestartContext(task.id);
    assert.equal(ctx2.task.status, 'IN_PROGRESS');
    assert.equal(ctx2.sessionCount, 2);
    assert.equal(ctx2.steps.length, 2);
    assert.equal(ctx2.steps[0].status, 'DONE');
    assert.equal(ctx2.steps[1].status, 'IN_PROGRESS');
    assert.equal(ctx2.nextUnfinishedStep?.id, gen1.step.id);
    db2.close();
  });

  it('asks for clarification when context is insufficient or when model tries to repeat a completed step', async () => {
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const steps = new TaskStepsStore(db);
    const task = tasks.create({ title: 'Study DBMS for placements' });
    steps.create(task.id, { title: 'List five important DBMS topics', status: 'DONE' });

    const repeatingSarvam = makeMockSarvam(() =>
      JSON.stringify({
        status: 'NEXT_STEP',
        stepTitle: 'List five important DBMS topics',
        actionDescription: 'Do it again.',
      }),
    );
    const service1 = new NextStepService(db, repeatingSarvam);
    const r1 = await service1.generateNextStep(task.id, {});
    assert.equal(r1.needsClarification, true);
    assert.equal(r1.step, null);
    assert.equal(steps.listByTask(task.id).length, 1);

    const clarifySarvam = makeMockSarvam(() =>
      JSON.stringify({
        status: 'NEEDS_CLARIFICATION',
        clarificationQuestion: 'Which five DBMS topics did you write down?',
      }),
    );
    const service2 = new NextStepService(db, clarifySarvam);
    const r2 = await service2.generateNextStep(task.id, {});
    assert.equal(r2.needsClarification, true);
    assert.match(r2.clarificationQuestion ?? '', /five DBMS topics/i);
    assert.equal(r2.step, null);
    db.close();
  });

  it('preserves completed session and step history when Sarvam fails', async () => {
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const steps = new TaskStepsStore(db);
    const focus = new FocusSessionService(db);
    const task = tasks.create({ title: 'Study OS' });
    const step1 = steps.create(task.id, { title: 'Skim chapter 1' });
    const s1 = focus.startSession({ taskId: task.id, stepId: step1.id });
    focus.completeSession(s1.id, {
      summary: 'Read chapter 1 intro',
      completedStepId: step1.id,
      markTaskDone: false,
    });

    const failingSarvam = makeMockSarvam(() => {
      throw new SarvamError({
        code: 'PROVIDER_ERROR',
        message: 'Sarvam temporarily unavailable',
        httpStatus: 503,
        retryable: true,
      });
    });

    const service = new NextStepService(db, failingSarvam);
    await assert.rejects(() => service.generateNextStep(task.id, { sessionId: s1.id }), SarvamError);

    // Everything completed remains untouched!
    assert.equal(tasks.get(task.id)?.status, 'IN_PROGRESS');
    assert.equal(steps.get(step1.id, task.id)?.status, 'DONE');
    assert.equal(steps.listByTask(task.id).length, 1);
    db.close();
  });
});
