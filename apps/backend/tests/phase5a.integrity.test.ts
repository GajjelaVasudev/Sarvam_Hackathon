import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, it } from 'node:test';
import { openDatabase, runMigrations } from '../src/db/database.js';
import { RecommendationHistoryStore } from '../src/modules/recommendations/recommendation-history.store.js';
import { InvalidTaskTransitionError } from '../src/modules/recommendations/task.state-machine.js';
import { TaskStore } from '../src/modules/recommendations/task.store.js';
import { SaarasClient } from '../src/modules/saaras/saaras.client.js';
import { SaarasService } from '../src/modules/saaras/saaras.service.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';
import { TaskUnderstandingService } from '../src/modules/tasks/task-understanding.service.js';

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 5A: blocker persistence, task lifecycle & recommendation history', () => {
  it('persists blocker on task confirm, retrieves it, and updates it safely', () => {
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const service = new TaskUnderstandingService(
      new SarvamService(new SarvamClient({ apiKey: 'sk_test_123' })),
      new SaarasService(new SaarasClient({ apiKey: 'sk_test_123' })),
      taskStore,
    );

    const confirmed = service.confirmDraft({
      title: 'Finish OS report',
      priority: 'HIGH',
      blocker: 'OVERWHELM',
      nextAction: 'Open report doc and write one line.',
      idempotencyKey: 'blk-1',
    });

    assert.equal(confirmed.blocker, 'OVERWHELM');
    assert.equal(confirmed.task.blocker, 'OVERWHELM');
    assert.equal(taskStore.get(confirmed.task.id)?.blocker, 'OVERWHELM');

    const updated = taskStore.update(confirmed.task.id, { blocker: 'LOW_ENERGY' });
    assert.equal(updated.blocker, 'LOW_ENERGY');

    const cleared = taskStore.update(confirmed.task.id, { blocker: null });
    assert.equal(cleared.blocker, null);
    db.close();
  });

  it('preserves legacy v6 task rows during migration 007 with nullable blocker', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarvam-mig7-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'v6.sqlite');

    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
      INSERT INTO schema_migrations VALUES (1, '001_initial_sessions', '2026-12-25T00:00:00.000Z');
      INSERT INTO schema_migrations VALUES (2, '002_gmail_integration', '2026-12-25T00:00:00.000Z');
      INSERT INTO schema_migrations VALUES (3, '003_gmail_send_hardening', '2026-12-25T00:00:00.000Z');
      INSERT INTO schema_migrations VALUES (4, '004_google_calendar_oauth', '2026-12-25T00:00:00.000Z');
      INSERT INTO schema_migrations VALUES (5, '005_tasks', '2026-12-25T00:00:00.000Z');
      INSERT INTO schema_migrations VALUES (6, '006_task_confirm_idempotency', '2026-12-25T00:00:00.000Z');
      CREATE TABLE sessions (id TEXT PRIMARY KEY);
      CREATE TABLE session_progress (id INTEGER PRIMARY KEY);
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY, session_id TEXT, title TEXT NOT NULL, description TEXT,
        estimated_minutes INTEGER, priority TEXT NOT NULL DEFAULT 'MEDIUM',
        due_at TEXT, status TEXT NOT NULL DEFAULT 'TODO', next_action TEXT,
        confirm_idempotency_key TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      INSERT INTO tasks VALUES (
        'legacy-t1', NULL, 'Old task', NULL, 30, 'HIGH', NULL, 'IN_PROGRESS',
        'Start step 1', 'old-k', '2026-12-25T01:00:00.000Z', '2026-12-25T01:00:00.000Z'
      );
    `);

    const applied = runMigrations(legacy);
    assert.ok(applied >= 1);
    const mig7 = legacy
      .prepare('SELECT version FROM schema_migrations WHERE version = 7')
      .get() as unknown as { version: number } | undefined;
    assert.equal(mig7?.version, 7);

    const store = new TaskStore(legacy);
    const preserved = store.get('legacy-t1');
    assert.ok(preserved);
    assert.equal(preserved.title, 'Old task');
    assert.equal(preserved.status, 'IN_PROGRESS');
    assert.equal(preserved.blocker, null);
    legacy.close();
  });

  it('enforces legal task lifecycle transitions and keeps DONE terminal', () => {
    const db = openDatabase(':memory:');
    const store = new TaskStore(db);
    const task = store.create({ title: 'Study CN', priority: 'MEDIUM', status: 'TODO' });

    const wip = store.update(task.id, { status: 'IN_PROGRESS' });
    assert.equal(wip.status, 'IN_PROGRESS');

    // IN_PROGRESS -> TODO is invalid
    assert.throws(
      () => store.update(task.id, { status: 'TODO' }),
      (err: unknown) => err instanceof InvalidTaskTransitionError,
    );

    const parked = store.update(task.id, { status: 'PARKED' });
    assert.equal(parked.status, 'PARKED');

    const resumed = store.update(task.id, { status: 'IN_PROGRESS' });
    assert.equal(resumed.status, 'IN_PROGRESS');

    const done = store.update(task.id, { status: 'DONE' });
    assert.equal(done.status, 'DONE');

    // Unrelated update preserves DONE
    const edited = store.update(task.id, { title: 'Study CN (updated)' });
    assert.equal(edited.status, 'DONE');

    // DONE -> IN_PROGRESS / TODO / PARKED are rejected
    assert.throws(
      () => store.update(task.id, { status: 'IN_PROGRESS' }),
      (err: unknown) => err instanceof InvalidTaskTransitionError,
    );
    assert.throws(
      () => store.update(task.id, { status: 'TODO' }),
      (err: unknown) => err instanceof InvalidTaskTransitionError,
    );
    db.close();
  });

  it('persists recommendation history idempotently, updates outcomes, and survives task deletion', () => {
    const db = openDatabase(':memory:');
    const taskStore = new TaskStore(db);
    const historyStore = new RecommendationHistoryStore(db);

    const t1 = taskStore.create({ title: 'Lab report', priority: 'HIGH', status: 'TODO' });

    const first = historyStore.record(t1.id, 'rec-key-1');
    assert.equal(first.duplicate, false);
    assert.equal(first.entry.outcome, 'PENDING');

    const dup = historyStore.record(t1.id, 'rec-key-1');
    assert.equal(dup.duplicate, true);
    assert.equal(dup.entry.id, first.entry.id);

    const started = historyStore.updateOutcome(first.entry.id, 'STARTED');
    assert.equal(started.outcome, 'STARTED');
    assert.deepEqual(historyStore.getRecentTaskIds(5), [t1.id]);

    // Delete task -> history row remains with task_id = null; recent query stays clean
    assert.equal(taskStore.delete(t1.id), true);
    assert.equal(historyStore.get(first.entry.id)?.taskId, null);
    assert.deepEqual(historyStore.getRecentTaskIds(5), []);
    assert.equal(historyStore.list(10).length, 1);
    db.close();
  });
});
