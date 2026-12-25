import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase, runMigrations } from '../src/db/database.js';
import { GmailClient } from '../src/modules/gmail/gmail.client.js';
import { GmailError } from '../src/modules/gmail/gmail.errors.js';
import { GmailOAuthService } from '../src/modules/gmail/gmail.oauth.js';
import { GmailService } from '../src/modules/gmail/gmail.service.js';
import { GmailStore } from '../src/modules/gmail/gmail.store.js';
import { GMAIL_OAUTH_SCOPES } from '../src/modules/gmail/gmail.types.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';
import { encryptSecret } from '../src/utils/crypto.js';

const TEST_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createHardeningHarness(gmailFetch: typeof fetch, dbPath = ':memory:') {
  const db = openDatabase(dbPath);
  const store = new GmailStore(db);
  store.saveConnection({
    email: 'student@university.edu',
    scopes: [...GMAIL_OAUTH_SCOPES],
    accessTokenEnc: encryptSecret('valid-access', TEST_ENC_KEY),
    refreshTokenEnc: encryptSecret('valid-refresh', TEST_ENC_KEY),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    status: 'connected',
  });

  const oauth = new GmailOAuthService({
    clientId: 'cid',
    clientSecret: 'csecret',
    redirectUrl: 'http://localhost:3000/api/gmail/auth/callback',
    encryptionKey: TEST_ENC_KEY,
    store,
  });
  const client = new GmailClient({ fetchImpl: gmailFetch });
  const sarvam = new SarvamService(new SarvamClient({ apiKey: 'sk_test_123456' }));
  const service = new GmailService(oauth, client, store, sarvam);
  return { db, store, service };
}

function getAuditActions(db: DatabaseSync): string[] {
  const rows = db
    .prepare('SELECT action_type FROM action_audit_log ORDER BY id ASC')
    .all() as Array<{ action_type: string }>;
  return rows.map((r) => r.action_type);
}

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Gmail draft send hardening: approval & integrity', () => {
  it('blocks missing approval (400) and approved: false (403) and logs SEND_BLOCKED', async () => {
    const h = createHardeningHarness(async () => jsonRes(200, { id: 'gd-1' }));
    const app = createApp({ gmailService: h.service });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    try {
      const draft = h.store.createDraftRecord({
        gmailDraftId: 'gd-1',
        gmailMessageId: 'gm-1',
        recipient: 'prof@university.edu',
        subject: 'Question',
        bodyPreview: 'Hello Professor',
      });

      const missingRes = await fetch(`${baseUrl}/api/gmail/drafts/${draft.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(missingRes.status, 400);

      const falseRes = await fetch(`${baseUrl}/api/gmail/drafts/${draft.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved: false }),
      });
      assert.equal(falseRes.status, 403);
      assert.ok(getAuditActions(h.db).includes('SEND_BLOCKED'));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      h.db.close();
    }
  });

  it('invalidates previous approval when draft content is edited', async () => {
    const h = createHardeningHarness(async (input, init) => {
      if (init?.method === 'PUT' && String(input).includes('/drafts/gd-1')) {
        return jsonRes(200, { id: 'gd-1', message: { id: 'gm-2' } });
      }
      return jsonRes(404, { error: { message: 'Not found' } });
    });

    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-1',
      gmailMessageId: 'gm-1',
      recipient: 'prof@university.edu',
      subject: 'Draft v1',
      bodyPreview: 'Body v1',
    });

    const approved = h.service.approveDraft(draft.id);
    assert.equal(approved.status, 'APPROVED');
    assert.ok(approved.approvedAt);
    assert.ok(approved.approvedContentHash);

    const edited = await h.service.updateDraft(draft.id, { body: 'Body v2 edited' });
    assert.equal(edited.status, 'DRAFT');
    assert.equal(edited.approvedAt, null);
    assert.equal(edited.approvedContentHash, null);
    assert.notEqual(edited.contentHash, approved.contentHash);

    // Must not send without fresh explicit approval
    await assert.rejects(
      () => h.service.sendApprovedDraft(draft.id, { approved: false }),
      (err: unknown) => err instanceof GmailError && err.code === 'APPROVAL_REQUIRED',
    );
    h.db.close();
  });
});

describe('Gmail draft send hardening: concurrency & idempotency', () => {
  it('allows only one Gmail send when two requests race on the same draft', async () => {
    let sendCalls = 0;
    let releaseSend!: () => void;
    const sendStarted = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });
    let finishSend!: () => void;
    const gate = new Promise<void>((resolve) => {
      finishSend = resolve;
    });

    const h = createHardeningHarness(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/drafts/send') && init?.method === 'POST') {
        sendCalls++;
        releaseSend();
        await gate;
        return jsonRes(200, { id: 'sent-race-1' });
      }
      if (url.includes('/messages/sent-race-1')) {
        return jsonRes(200, { id: 'sent-race-1', labelIds: ['SENT'] });
      }
      return jsonRes(404, {});
    });

    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-race',
      gmailMessageId: 'gm-race',
      recipient: 'prof@university.edu',
      subject: 'Race test',
      bodyPreview: 'Hello',
    });

    const firstPromise = h.service.sendApprovedDraft(draft.id, {
      approved: true,
      idempotencyKey: 'race-key',
    });

    await sendStarted;

    // Second simultaneous request with SAME idempotency key must be blocked with SEND_IN_PROGRESS
    await assert.rejects(
      () =>
        h.service.sendApprovedDraft(draft.id, {
          approved: true,
          idempotencyKey: 'race-key',
        }),
      (err: unknown) => err instanceof GmailError && err.code === 'SEND_IN_PROGRESS',
    );

    finishSend();
    const firstResult = await firstPromise;
    assert.equal(firstResult.verified, true);
    assert.equal(firstResult.draft.status, 'SENT');
    assert.equal(sendCalls, 1);

    // Retry after completion returns idempotent replay without calling send again
    const replay = await h.service.sendApprovedDraft(draft.id, {
      approved: true,
      idempotencyKey: 'race-key',
    });
    assert.equal(replay.replayed, true);
    assert.equal(sendCalls, 1);

    const actions = getAuditActions(h.db);
    assert.ok(actions.includes('SEND_APPROVED'));
    assert.ok(actions.includes('SEND_STARTED'));
    assert.ok(actions.includes('DUPLICATE_SEND_BLOCKED'));
    assert.ok(actions.includes('SEND_SUCCEEDED'));
    h.db.close();
  });

  it('rejects reusing an idempotencyKey for a different draft', async () => {
    const h = createHardeningHarness(async (input) => {
      const url = String(input);
      if (url.endsWith('/drafts/send')) return jsonRes(200, { id: 'sent-d1' });
      if (url.includes('/messages/sent-d1')) return jsonRes(200, { id: 'sent-d1', labelIds: ['SENT'] });
      return jsonRes(404, {});
    });

    const d1 = h.store.createDraftRecord({
      gmailDraftId: 'gd-1',
      gmailMessageId: 'gm-1',
      recipient: 'a@university.edu',
      subject: 'One',
      bodyPreview: 'First',
    });
    const d2 = h.store.createDraftRecord({
      gmailDraftId: 'gd-2',
      gmailMessageId: 'gm-2',
      recipient: 'b@university.edu',
      subject: 'Two',
      bodyPreview: 'Second',
    });

    await h.service.sendApprovedDraft(d1.id, { approved: true, idempotencyKey: 'shared-key' });

    await assert.rejects(
      () => h.service.sendApprovedDraft(d2.id, { approved: true, idempotencyKey: 'shared-key' }),
      (err: unknown) => err instanceof GmailError && err.code === 'IDEMPOTENCY_KEY_REUSED',
    );
    h.db.close();
  });
});

describe('Gmail draft send hardening: failure, SEND_UNKNOWN & reconciliation', () => {
  it('marks definite pre-send failure (429) as FAILED and allows safe retry', async () => {
    let attempt = 0;
    const h = createHardeningHarness(async (input) => {
      const url = String(input);
      if (url.endsWith('/drafts/send')) {
        attempt++;
        if (attempt === 1) return jsonRes(429, { error: { message: 'Rate limited' } });
        return jsonRes(200, { id: 'sent-retry-1' });
      }
      if (url.includes('/messages/sent-retry-1')) {
        return jsonRes(200, { id: 'sent-retry-1', labelIds: ['SENT'] });
      }
      return jsonRes(404, {});
    });

    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-429',
      gmailMessageId: 'gm-429',
      recipient: 'prof@university.edu',
      subject: 'Retry test',
      bodyPreview: 'Body',
    });

    await assert.rejects(
      () => h.service.sendApprovedDraft(draft.id, { approved: true }),
      (err: unknown) => err instanceof GmailError && err.code === 'GMAIL_RATE_LIMIT',
    );
    assert.equal(h.store.getDraftRecord(draft.id)?.status, 'FAILED');
    assert.ok(getAuditActions(h.db).includes('SEND_FAILED'));

    const retried = await h.service.sendApprovedDraft(draft.id, { approved: true });
    assert.equal(retried.draft.status, 'SENT');
    h.db.close();
  });

  it('marks timeout as SEND_UNKNOWN, blocks resend, and reconciles SENT / NOT_SENT / STILL_UNKNOWN', async () => {
    let mode: 'timeout' | 'verify_sent' | 'draft_exists' | 'missing_no_match' = 'timeout';
    const h = createHardeningHarness(async (input) => {
      const url = String(input);
      if (url.endsWith('/drafts/send')) {
        if (mode === 'timeout') {
          const abortErr = new Error('aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        return jsonRes(200, { id: 'sent-after-timeout' });
      }
      if (url.includes('/drafts/gd-timeout')) {
        if (mode === 'draft_exists') return jsonRes(200, { id: 'gd-timeout' });
        return jsonRes(404, { error: { message: 'Draft gone' } });
      }
      if (url.includes('/messages?')) {
        if (mode === 'verify_sent') {
          return jsonRes(200, { messages: [{ id: 'sent-after-timeout' }] });
        }
        return jsonRes(200, {});
      }
      if (url.includes('/messages/sent-after-timeout')) {
        return jsonRes(200, {
          id: 'sent-after-timeout',
          labelIds: ['SENT'],
          payload: {
            headers: [
              { name: 'Subject', value: 'Timeout test' },
              { name: 'From', value: 'student@university.edu' },
              { name: 'Date', value: new Date().toISOString() },
            ],
          },
        });
      }
      return jsonRes(404, {});
    });

    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-timeout',
      gmailMessageId: 'gm-timeout',
      recipient: 'prof@university.edu',
      subject: 'Timeout test',
      bodyPreview: 'Body',
    });

    // Timeout -> SEND_UNKNOWN
    await assert.rejects(
      () => h.service.sendApprovedDraft(draft.id, { approved: true }),
      (err: unknown) => err instanceof GmailError && err.code === 'TIMEOUT',
    );
    assert.equal(h.store.getDraftRecord(draft.id)?.status, 'SEND_UNKNOWN');
    assert.ok(getAuditActions(h.db).includes('SEND_UNKNOWN'));

    // Automatic/manual resend MUST be blocked while SEND_UNKNOWN
    await assert.rejects(
      () => h.service.sendApprovedDraft(draft.id, { approved: true }),
      (err: unknown) => err instanceof GmailError && err.code === 'SEND_OUTCOME_UNKNOWN',
    );

    // Case A: Draft gone & no Sent match -> STILL_UNKNOWN
    mode = 'missing_no_match';
    const stillUnknown = await h.service.reconcileDraft(draft.id);
    assert.equal(stillUnknown.outcome, 'STILL_UNKNOWN');
    assert.equal(stillUnknown.draft.status, 'SEND_UNKNOWN');

    // Case B: Original draft still exists -> NOT_SENT (transitions to FAILED, safe to retry)
    mode = 'draft_exists';
    const notSent = await h.service.reconcileDraft(draft.id);
    assert.equal(notSent.outcome, 'NOT_SENT');
    assert.equal(notSent.draft.status, 'FAILED');

    // Case C: Transition back via another timeout -> reconcile discovers SENT message in Sent Mail
    mode = 'timeout';
    await assert.rejects(() => h.service.sendApprovedDraft(draft.id, { approved: true }));
    mode = 'verify_sent';
    const reconciledSent = await h.service.reconcileDraft(draft.id);
    assert.equal(reconciledSent.outcome, 'SENT');
    assert.equal(reconciledSent.verified, true);
    assert.equal(reconciledSent.draft.status, 'SENT');
    assert.equal(reconciledSent.draft.sentMessageId, 'sent-after-timeout');
    assert.ok(getAuditActions(h.db).includes('SEND_RECONCILED'));
    h.db.close();
  });

  it('marks unverified send (missing SENT label) as SEND_UNKNOWN instead of FAILED', async () => {
    const h = createHardeningHarness(async (input) => {
      const url = String(input);
      if (url.endsWith('/drafts/send')) return jsonRes(200, { id: 'unverified-1' });
      if (url.includes('/messages/unverified-1')) {
        return jsonRes(200, { id: 'unverified-1', labelIds: ['DRAFT'] });
      }
      return jsonRes(404, {});
    });

    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-unv',
      gmailMessageId: 'gm-unv',
      recipient: 'prof@university.edu',
      subject: 'Unverified',
      bodyPreview: 'Body',
    });

    await assert.rejects(
      () => h.service.sendApprovedDraft(draft.id, { approved: true }),
      (err: unknown) => err instanceof GmailError && err.code === 'SEND_VERIFICATION_FAILED',
    );
    const saved = h.store.getDraftRecord(draft.id)!;
    assert.equal(saved.status, 'SEND_UNKNOWN');
    assert.equal(saved.sentMessageId, 'unverified-1');
    h.db.close();
  });

  it('preserves existing v2 gmail_drafts rows during non-destructive migration 003', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarvam-mig3-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'v2.sqlite');

    // Simulate a legacy v2 database before migration 003
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
      INSERT INTO schema_migrations VALUES (1, '001_initial_sessions', '2026-12-25T00:00:00.000Z');
      INSERT INTO schema_migrations VALUES (2, '002_gmail_integration', '2026-12-25T00:00:00.000Z');
      CREATE TABLE sessions (id TEXT PRIMARY KEY);
      CREATE TABLE session_progress (id INTEGER PRIMARY KEY);
      CREATE TABLE gmail_drafts (
        id TEXT PRIMARY KEY, session_id TEXT, gmail_draft_id TEXT NOT NULL,
        gmail_message_id TEXT, recipient TEXT NOT NULL, subject TEXT NOT NULL,
        body_preview TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('DRAFT', 'APPROVED', 'SENT', 'FAILED')),
        approved_at TEXT, sent_at TEXT, sent_message_id TEXT, send_idempotency_key TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      INSERT INTO gmail_drafts VALUES (
        'old-1', NULL, 'gd-old', 'gm-old', 'a@uni.edu', 'Old sent', 'Body',
        'SENT', '2026-12-25T01:00:00.000Z', '2026-12-25T01:00:01.000Z', 'msg-old', 'k-old',
        '2026-12-25T00:59:00.000Z', '2026-12-25T01:00:01.000Z'
      );
    `);
    const applied = runMigrations(legacy);
    assert.ok(applied >= 1);
    const mig3 = legacy
      .prepare('SELECT version FROM schema_migrations WHERE version = 3')
      .get() as unknown as { version: number } | undefined;
    assert.equal(mig3?.version, 3);

    const store = new GmailStore(legacy);
    const preserved = store.getDraftRecord('old-1');
    assert.ok(preserved);
    assert.equal(preserved.status, 'SENT');
    assert.equal(preserved.accountId, 'default');
    assert.equal(preserved.sentMessageId, 'msg-old');
    assert.equal(preserved.sendIdempotencyKey, 'k-old');

    // Never allow SENT to be overwritten to FAILED
    const stillSent = store.markSendFailed({
      draftId: 'old-1',
      attemptId: null,
      errorCode: 'ERR',
      errorMessage: 'Should not overwrite',
    });
    assert.equal(stillSent.status, 'SENT');
    legacy.close();
  });

  it('rejects claiming an APPROVED draft if content no longer matches approved_content_hash', () => {
    const h = createHardeningHarness(async () => jsonRes(200, { id: 'sent-nope' }));
    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-tamper',
      gmailMessageId: 'gm-tamper',
      recipient: 'prof@university.edu',
      subject: 'Original subject',
      bodyPreview: 'Original body',
    });
    h.service.approveDraft(draft.id);

    // Simulate out-of-band DB modification altering body after approval
    h.db.prepare("UPDATE gmail_drafts SET body_preview = 'Tampered body' WHERE id = ?").run(draft.id);

    assert.throws(
      () => h.store.claimDraftForSend({ draftId: draft.id }),
      (err: unknown) => err instanceof GmailError && err.code === 'APPROVAL_REQUIRED',
    );
    h.db.close();
  });

  it('reconciliation ignores Sent Mail messages linked to another draft or predating attempt', async () => {
    const oldDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const h = createHardeningHarness(async (input) => {
      const url = String(input);
      if (url.endsWith('/drafts/send')) {
        const abortErr = new Error('aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (url.includes('/drafts/gd-rec2')) {
        return jsonRes(404, { error: { message: 'Draft gone' } });
      }
      if (url.includes('/messages?')) {
        return jsonRes(200, { messages: [{ id: 'old-linked-msg' }, { id: 'old-date-msg' }] });
      }
      if (url.includes('/messages/old-linked-msg')) {
        return jsonRes(200, {
          id: 'old-linked-msg',
          labelIds: ['SENT'],
          payload: {
            headers: [
              { name: 'Subject', value: 'Follow up' },
              { name: 'Date', value: new Date().toISOString() },
            ],
          },
        });
      }
      if (url.includes('/messages/old-date-msg')) {
        return jsonRes(200, {
          id: 'old-date-msg',
          labelIds: ['SENT'],
          payload: {
            headers: [
              { name: 'Subject', value: 'Follow up' },
              { name: 'Date', value: oldDate },
            ],
          },
        });
      }
      return jsonRes(404, {});
    });

    // Another draft already owns old-linked-msg
    const other = h.store.createDraftRecord({
      gmailDraftId: 'gd-other',
      gmailMessageId: 'gm-other',
      recipient: 'prof@university.edu',
      subject: 'Follow up',
      bodyPreview: 'Other draft',
    });
    h.db
      .prepare("UPDATE gmail_drafts SET status = 'SENT', sent_message_id = 'old-linked-msg' WHERE id = ?")
      .run(other.id);

    const draft = h.store.createDraftRecord({
      gmailDraftId: 'gd-rec2',
      gmailMessageId: 'gm-rec2',
      recipient: 'prof@university.edu',
      subject: 'Follow up',
      bodyPreview: 'New draft',
    });

    await assert.rejects(() => h.service.sendApprovedDraft(draft.id, { approved: true }));
    const res = await h.service.reconcileDraft(draft.id);
    assert.equal(res.outcome, 'STILL_UNKNOWN');
    assert.equal(res.draft.status, 'SEND_UNKNOWN');
    h.db.close();
  });
});
