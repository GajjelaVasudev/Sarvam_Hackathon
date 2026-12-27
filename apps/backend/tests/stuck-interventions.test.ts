import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../src/db/database.js';
import type { BlockerCategory } from '../src/modules/agent/agent.schemas.js';
import { TaskStepsStore } from '../src/modules/recommendations/task-steps.store.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { SarvamError } from '../src/modules/sarvam/sarvam.errors.js';
import type { SarvamService } from '../src/modules/sarvam/sarvam.service.js';
import { FocusSessionService } from '../src/modules/sessions/focus-session.service.js';
import {
  BLOCKER_INTERVENTION_LIBRARY,
  InterventionService,
} from '../src/modules/sessions/intervention.service.js';

const ALL_BLOCKERS: BlockerCategory[] = [
  'OVERWHELM',
  'UNCERTAINTY',
  'FEAR_PERFECTIONISM',
  'DISTRACTION',
  'LOW_ENERGY',
  'BOREDOM',
  'OTHER',
];

describe('Stage 3: Blocker-aware stuck interventions & outcomes', () => {
  it('provides distinct concrete interventions for all seven blocker categories', async () => {
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const steps = new TaskStepsStore(db);
    const focus = new FocusSessionService(db);
    const interventions = new InterventionService(db);

    const task = tasks.create({ title: 'Study DBMS for placements' });
    const step = steps.create(task.id, { title: 'Understand three-schema architecture' });
    const session = focus.startSession({ taskId: task.id, stepId: step.id });

    const seenStrategies = new Set<string>();
    const seenActions = new Set<string>();

    for (const blocker of ALL_BLOCKERS) {
      const created = await interventions.createStuckIntervention(session.id, {
        blocker,
        useAi: false,
      });
      assert.equal(created.detectedBlocker, blocker);
      assert.equal(created.strategy, BLOCKER_INTERVENTION_LIBRARY[blocker].strategy);
      assert.match(created.suggestedAction, /three-schema architecture/);
      seenStrategies.add(created.strategy);
      seenActions.add(created.suggestedAction);
    }

    assert.equal(seenStrategies.size, 7);
    assert.equal(seenActions.size, 7);
    // Parent task & active session remain intact
    assert.equal(tasks.get(task.id)?.status, 'IN_PROGRESS');
    assert.equal(focus.getActiveSession()?.id, session.id);
    db.close();
  });

  it('falls back safely when Sarvam fails and persists corrected blocker & outcomes', async () => {
    const db = openDatabase(':memory:');
    const tasks = new TaskStore(db);
    const focus = new FocusSessionService(db);

    const failingSarvam = {
      async generateCompletion() {
        throw new SarvamError({
          code: 'TIMEOUT',
          message: 'Timed out',
          httpStatus: 504,
          retryable: true,
        });
      },
    } as unknown as SarvamService;

    const interventions = new InterventionService(db, failingSarvam);
    const task = tasks.create({
      title: 'Study OS',
      blocker: 'OVERWHELM',
      nextAction: 'Read virtual memory intro',
    });
    const session = focus.startSession({ taskId: task.id });
    assert.ok(session.stepId); // Auto-created initial step!

    const created = await interventions.createStuckIntervention(session.id, {
      explanation: 'I do not understand page tables at all',
      blocker: 'UNCERTAINTY',
      useAi: true,
    });
    assert.equal(created.source, 'deterministic');
    assert.equal(created.detectedBlocker, 'UNCERTAINTY');

    const updated = interventions.recordOutcome(session.id, created.id, {
      correctedBlocker: 'OVERWHELM',
      tried: true,
      helped: true,
      outcomeNotes: 'Looked up one diagram and it clicked.',
    });
    assert.equal(updated.correctedBlocker, 'OVERWHELM');
    assert.equal(updated.tried, true);
    assert.equal(updated.helped, true);
    assert.equal(updated.outcomeNotes, 'Looked up one diagram and it clicked.');

    const list = interventions.listBySession(session.id);
    assert.equal(list.length, 1);
    assert.equal(focus.getActiveSession()?.id, session.id);
    db.close();
  });
});
