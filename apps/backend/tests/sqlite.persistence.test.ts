import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase, runMigrations } from '../src/db/database.js';
import { SqliteSessionStore } from '../src/db/sqlite-session.store.js';
import { AgentService } from '../src/modules/agent/agent.service.js';
import {
  ConcurrentModificationError,
  SessionNotFoundError,
} from '../src/modules/agent/session.store.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarvam-phase3-'));
  tempDirs.push(dir);
  return path.join(dir, 'test.sqlite');
}

function mockSarvamUnderstand(blocker = 'OVERWHELM', task = 'Write OS assignment') {
  return new SarvamService(
    new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            id: 'mock-id',
            model: 'sarvam-105b',
            choices: [
              {
                index: 0,
                message: {
                  role: 'assistant',
                  content: JSON.stringify({
                    task,
                    blocker,
                    confidence: 0.9,
                    reason: 'Student explicitly mentioned feeling overwhelmed.',
                    clarificationNeeded: false,
                    clarificationQuestion: null,
                    suggestedFirstAction:
                      'Open the OS assignment document and write one rough title line.',
                  }),
                },
                finish_reason: 'stop',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    }),
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SQLite migrations & persistence', () => {
  it('initializes schema idempotently', () => {
    const dbPath = createTempDbPath();
    const db = openDatabase(dbPath);
    const secondRunCount = runMigrations(db);
    assert.equal(secondRunCount, 0);

    const rows = db
      .prepare('SELECT version, name FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: number; name: string }>;
    assert.equal(rows.length, 11);
    assert.equal(rows[0].version, 1);
    assert.equal(rows[1].version, 2);
    assert.equal(rows[2].version, 3);
    assert.equal(rows[3].version, 4);
    assert.equal(rows[4].version, 5);
    assert.equal(rows[5].version, 6);
    assert.equal(rows[6].version, 7);
    assert.equal(rows[7].version, 8);
    assert.equal(rows[8].version, 9);
    assert.equal(rows[9].version, 10);
    assert.equal(rows[10].version, 11);
    db.close();
  });

  it('persists full session state across store close and reopen (restart recovery)', async () => {
    const dbPath = createTempDbPath();
    const store1 = new SqliteSessionStore(dbPath);
    const agent1 = new AgentService(mockSarvamUnderstand(), store1);

    const created = await agent1.createSession({
      intention: 'I keep postponing my OS assignment because it feels overwhelming.',
      source: 'voice',
      detectedLanguageCode: 'en-IN',
    });

    agent1.correctBlocker(created.id, 'UNCERTAINTY', 'Unsure which prompt option to pick');
    agent1.startWorking(created.id);
    agent1.recordProgress(
      created.id,
      'Listed the two essay prompt options',
      'Pick one prompt and write a single thesis line',
      'prog-1',
    );
    agent1.parkSession(created.id, 'Dinner break');
    store1.close();

    // Simulate backend restart with a brand new store instance pointing to the same file
    const store2 = new SqliteSessionStore(dbPath);
    const recovered = store2.require(created.id);

    assert.equal(recovered.id, created.id);
    assert.equal(recovered.state, 'PARKED');
    assert.equal(
      recovered.originalIntention,
      'I keep postponing my OS assignment because it feels overwhelming.',
    );
    assert.equal(recovered.source, 'voice');
    assert.equal(recovered.detectedLanguageCode, 'en-IN');
    assert.equal(recovered.task, 'Write OS assignment');
    assert.equal(recovered.blocker, 'UNCERTAINTY');
    assert.equal(recovered.blockerCorrections.length, 1);
    assert.equal(recovered.blockerCorrections[0].fromBlocker, 'OVERWHELM');
    assert.equal(recovered.blockerCorrections[0].toBlocker, 'UNCERTAINTY');
    assert.equal(recovered.intervention?.strategy, 'CLARIFY_BY_DRAFTING');
    assert.equal(recovered.completedWork.length, 1);
    assert.equal(recovered.completedWork[0].summary, 'Listed the two essay prompt options');
    assert.equal(recovered.nextAction, 'Pick one prompt and write a single thesis line');
    assert.equal(recovered.parkReason, 'Dinner break');
    assert.ok(recovered.version > 1);
    assert.ok(recovered.createdAt);
    assert.ok(recovered.updatedAt);

    store2.close();
  });

  it('prevents duplicate progress entries with idempotencyKey and consecutive duplicate summary', async () => {
    const dbPath = createTempDbPath();
    const store = new SqliteSessionStore(dbPath);
    const agent = new AgentService(mockSarvamUnderstand(), store);

    const session = await agent.createSession({
      intention: 'Write my OS assignment tonight.',
      source: 'text',
    });

    agent.startWorking(session.id);
    agent.recordProgress(session.id, 'Created document outline', undefined, 'key-abc');
    const afterDupKey = agent.recordProgress(
      session.id,
      'Created document outline (retry)',
      undefined,
      'key-abc',
    );
    assert.equal(afterDupKey.completedWork.length, 1);

    const afterDupSummary = agent.recordProgress(session.id, 'Created document outline');
    assert.equal(afterDupSummary.completedWork.length, 1);

    const afterNew = agent.recordProgress(session.id, 'Drafted intro sentence');
    assert.equal(afterNew.completedWork.length, 2);

    store.close();
  });

  it('detects concurrent/stale updates via optimistic version check', () => {
    const dbPath = createTempDbPath();
    const store = new SqliteSessionStore(dbPath);
    const session = store.create({
      originalIntention: 'Read chapter 4 notes',
      source: 'text',
    });
    assert.equal(session.version, 1);

    const updated = store.transition(session.id, 'ACTION_OFFERED', 1);
    assert.equal(updated.version, 2);

    assert.throws(
      () => store.transition(session.id, 'WORKING', 1),
      (err: unknown) => err instanceof ConcurrentModificationError,
    );

    assert.throws(
      () => store.require('non-existent-id'),
      (err: unknown) => err instanceof SessionNotFoundError,
    );

    store.close();
  });

  it('recovers session through HTTP API after simulated server restart and rejects invalid ops', async () => {
    const dbPath = createTempDbPath();

    // Server instance 1
    const store1 = new SqliteSessionStore(dbPath);
    const app1 = createApp({
      sessionStore: store1,
      sarvamService: mockSarvamUnderstand(),
    });
    const server1 = await new Promise<ReturnType<typeof app1.listen>>((resolve) => {
      const s = app1.listen(0, () => resolve(s));
    });
    const url1 = `http://127.0.0.1:${(server1.address() as AddressInfo).port}`;

    const createRes = await fetch(`${url1}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intention: 'I keep postponing my OS assignment because it feels overwhelming.',
      }),
    });
    const created = (await createRes.json()) as { success: boolean; data: { id: string } };
    assert.equal(createRes.status, 201);

    const sessionId = created.data.id;

    // Invalid state transition: ACTION_OFFERED -> DONE directly is disallowed
    const badTransitionRes = await fetch(`${url1}/api/sessions/${sessionId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badTransitionRes.status, 409);

    // Invalid base64 audio rejected cleanly with 400
    const badAudioRes = await fetch(`${url1}/api/speech/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: '!!!not-base64!!!', mimeType: 'audio/wav' }),
    });
    assert.equal(badAudioRes.status, 400);

    // Shutdown server 1 & close SQLite handle
    await new Promise<void>((resolve) => server1.close(() => resolve()));
    store1.close();

    // Server instance 2 (fresh Express app & fresh SQLite connection)
    const store2 = new SqliteSessionStore(dbPath);
    const app2 = createApp({
      sessionStore: store2,
      sarvamService: mockSarvamUnderstand(),
    });
    const server2 = await new Promise<ReturnType<typeof app2.listen>>((resolve) => {
      const s = app2.listen(0, () => resolve(s));
    });
    const url2 = `http://127.0.0.1:${(server2.address() as AddressInfo).port}`;

    const getRes = await fetch(`${url2}/api/sessions/${sessionId}`);
    const fetched = (await getRes.json()) as {
      success: boolean;
      data: { id: string; state: string; task: string; blocker: string };
    };
    assert.equal(getRes.status, 200);
    assert.equal(fetched.data.id, sessionId);
    assert.equal(fetched.data.state, 'ACTION_OFFERED');
    assert.equal(fetched.data.blocker, 'OVERWHELM');

    const missingRes = await fetch(`${url2}/api/sessions/does-not-exist`);
    assert.equal(missingRes.status, 404);

    await new Promise<void>((resolve) => server2.close(() => resolve()));
    store2.close();
  });
});
