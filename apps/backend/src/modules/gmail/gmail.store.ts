import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { GmailError } from './gmail.errors.js';
import { canTransitionDraft, isEligibleForEdit } from './gmail.state-machine.js';
import type { DraftStatus, GmailDraftRecord, GmailSendAttemptRecord } from './gmail.types.js';

export function computeDraftContentHash(recipient: string, subject: string, body: string): string {
  const canonical = JSON.stringify({
    to: recipient.trim().toLowerCase(),
    subject: subject.trim(),
    body,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export interface StoredGoogleConnection {
  id: string;
  email: string | null;
  scopes: string[];
  accessTokenEnc: string;
  refreshTokenEnc: string | null;
  expiresAt: string | null;
  status: 'connected' | 'revoked' | 'error';
  connectedAt: string;
  updatedAt: string;
}

interface ConnectionRow {
  id: string;
  email: string | null;
  scopes_json: string;
  access_token_enc: string;
  refresh_token_enc: string | null;
  expires_at: string | null;
  status: 'connected' | 'revoked' | 'error';
  connected_at: string;
  updated_at: string;
}

interface DraftRow {
  id: string;
  account_id: string;
  session_id: string | null;
  gmail_draft_id: string;
  gmail_message_id: string | null;
  recipient: string;
  subject: string;
  body_preview: string;
  content_hash: string | null;
  approved_content_hash: string | null;
  status: DraftStatus;
  approved_at: string | null;
  send_attempt_id: string | null;
  send_started_at: string | null;
  sent_at: string | null;
  sent_message_id: string | null;
  send_idempotency_key: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  reconciled_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

interface AttemptRow {
  id: string;
  draft_id: string;
  account_id: string;
  idempotency_key: string | null;
  status: 'STARTED' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';
  started_at: string;
  finished_at: string | null;
  gmail_message_id: string | null;
  error_code: string | null;
  error_message: string | null;
}

export type ClaimDraftResult =
  | { kind: 'claimed'; draft: GmailDraftRecord; attemptId: string }
  | { kind: 'already_sent_replay'; draft: GmailDraftRecord };

export class GmailStore {
  constructor(private readonly db: DatabaseSync) {}

  saveOAuthState(state: string, expiresAtIso: string): void {
    this.db
      .prepare('INSERT INTO oauth_states (state, expires_at, created_at) VALUES (?, ?, ?)')
      .run(state, expiresAtIso, new Date().toISOString());
  }

  consumeOAuthState(state: string): boolean {
    const now = new Date().toISOString();
    return this.inTransaction(() => {
      const row = this.db
        .prepare('SELECT state, expires_at FROM oauth_states WHERE state = ?')
        .get(state) as unknown as { state: string; expires_at: string } | undefined;

      this.db.prepare('DELETE FROM oauth_states WHERE state = ? OR expires_at < ?').run(state, now);
      if (!row) return false;
      return row.expires_at >= now;
    });
  }

  saveConnection(params: {
    id?: string;
    email: string | null;
    scopes: string[];
    accessTokenEnc: string;
    refreshTokenEnc: string | null;
    expiresAt: string | null;
    status?: 'connected' | 'revoked' | 'error';
  }): StoredGoogleConnection {
    const id = params.id ?? 'default';
    const now = new Date().toISOString();
    const existing = this.getConnection(id);
    const connectedAt = existing?.connectedAt ?? now;
    const refreshTokenEnc = params.refreshTokenEnc ?? existing?.refreshTokenEnc ?? null;

    this.db
      .prepare(
        `INSERT INTO google_connections (
          id, email, scopes_json, access_token_enc, refresh_token_enc,
          expires_at, status, connected_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          email = excluded.email,
          scopes_json = excluded.scopes_json,
          access_token_enc = excluded.access_token_enc,
          refresh_token_enc = excluded.refresh_token_enc,
          expires_at = excluded.expires_at,
          status = excluded.status,
          updated_at = excluded.updated_at`,
      )
      .run(
        id,
        params.email,
        JSON.stringify(params.scopes),
        params.accessTokenEnc,
        refreshTokenEnc,
        params.expiresAt,
        params.status ?? 'connected',
        connectedAt,
        now,
      );

    return this.getConnection(id)!;
  }

  getConnection(id = 'default'): StoredGoogleConnection | null {
    const row = this.db
      .prepare('SELECT * FROM google_connections WHERE id = ?')
      .get(id) as unknown as ConnectionRow | undefined;

    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      scopes: JSON.parse(row.scopes_json) as string[],
      accessTokenEnc: row.access_token_enc,
      refreshTokenEnc: row.refresh_token_enc,
      expiresAt: row.expires_at,
      status: row.status,
      connectedAt: row.connected_at,
      updatedAt: row.updated_at,
    };
  }

  updateConnectionStatus(status: 'connected' | 'revoked' | 'error', id = 'default'): void {
    this.db
      .prepare('UPDATE google_connections SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), id);
  }

  deleteConnection(id = 'default'): void {
    this.db.prepare('DELETE FROM google_connections WHERE id = ?').run(id);
  }

  createDraftRecord(params: {
    accountId?: string;
    sessionId?: string | null;
    gmailDraftId: string;
    gmailMessageId: string | null;
    recipient: string;
    subject: string;
    bodyPreview: string;
  }): GmailDraftRecord {
    const id = crypto.randomUUID();
    const accountId = params.accountId ?? 'default';
    const now = new Date().toISOString();
    const contentHash = computeDraftContentHash(
      params.recipient,
      params.subject,
      params.bodyPreview,
    );

    this.db
      .prepare(
        `INSERT INTO gmail_drafts (
          id, account_id, session_id, gmail_draft_id, gmail_message_id, recipient,
          subject, body_preview, content_hash, status, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 1, ?, ?)`,
      )
      .run(
        id,
        accountId,
        params.sessionId ?? null,
        params.gmailDraftId,
        params.gmailMessageId,
        params.recipient,
        params.subject,
        params.bodyPreview,
        contentHash,
        now,
        now,
      );

    return this.getDraftRecord(id)!;
  }

  getDraftRecord(id: string): GmailDraftRecord | null {
    const row = this.db
      .prepare('SELECT * FROM gmail_drafts WHERE id = ?')
      .get(id) as unknown as DraftRow | undefined;
    return row ? this.mapDraftRow(row) : null;
  }

  findDraftBySendIdempotencyKey(key: string, accountId = 'default'): GmailDraftRecord | null {
    const row = this.db
      .prepare('SELECT * FROM gmail_drafts WHERE account_id = ? AND send_idempotency_key = ?')
      .get(accountId, key) as unknown as DraftRow | undefined;
    return row ? this.mapDraftRow(row) : null;
  }

  approveDraft(id: string, accountId = 'default'): GmailDraftRecord {
    return this.inTransaction(() => {
      const row = this.getDraftRowOrThrow(id);
      if (row.account_id !== accountId) {
        throw new GmailError({
          code: 'DRAFT_NOT_FOUND',
          message: `Draft not found: ${id}`,
          httpStatus: 404,
        });
      }
      if (!canTransitionDraft(row.status, 'APPROVED')) {
        throw new GmailError({
          code: 'INVALID_DRAFT_STATE',
          message: `Cannot approve draft in status ${row.status}.`,
          httpStatus: 409,
        });
      }
      const contentHash =
        row.content_hash ??
        computeDraftContentHash(row.recipient, row.subject, row.body_preview);
      const now = new Date().toISOString();

      this.db
        .prepare(
          `UPDATE gmail_drafts SET
            status = 'APPROVED',
            content_hash = ?,
            approved_content_hash = ?,
            approved_at = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND status = ?`,
        )
        .run(contentHash, contentHash, now, now, id, row.status);

      return this.getDraftRecord(id)!;
    });
  }

  /**
   * Atomically claims a draft for sending inside an IMMEDIATE SQLite transaction.
   * Prevents concurrent duplicate sends, enforces scoped idempotency uniqueness,
   * binds approval hash to exact content, and creates a durable send attempt record
   * BEFORE the external Gmail API call is made.
   */
  claimDraftForSend(params: {
    draftId: string;
    accountId?: string;
    idempotencyKey?: string;
  }): ClaimDraftResult {
    const accountId = params.accountId ?? 'default';

    return this.inTransaction(() => {
      const row = this.getDraftRowOrThrow(params.draftId);
      if (row.account_id !== accountId) {
        throw new GmailError({
          code: 'DRAFT_NOT_FOUND',
          message: `Draft not found: ${params.draftId}`,
          httpStatus: 404,
        });
      }

      // 1. Check idempotency key ownership scoped to account_id
      if (params.idempotencyKey) {
        const keyOwner = this.db
          .prepare('SELECT * FROM gmail_drafts WHERE account_id = ? AND send_idempotency_key = ?')
          .get(accountId, params.idempotencyKey) as unknown as DraftRow | undefined;

        if (keyOwner && keyOwner.id !== row.id) {
          throw new GmailError({
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'This idempotencyKey has already been used for a different draft.',
            httpStatus: 409,
          });
        }

        if (keyOwner && keyOwner.id === row.id) {
          if (keyOwner.status === 'SENT') {
            return { kind: 'already_sent_replay', draft: this.mapDraftRow(keyOwner) };
          }
          if (keyOwner.status === 'SENDING') {
            throw new GmailError({
              code: 'SEND_IN_PROGRESS',
              message: 'A send attempt for this draft is already in progress.',
              httpStatus: 409,
            });
          }
          if (keyOwner.status === 'SEND_UNKNOWN') {
            throw new GmailError({
              code: 'SEND_OUTCOME_UNKNOWN',
              message:
                'A previous send attempt has an uncertain outcome. Reconcile before attempting any retry.',
              httpStatus: 409,
            });
          }
        }
      }

      // 2. Check current draft state before attempting atomic claim
      if (row.status === 'SENT') {
        throw new GmailError({
          code: 'DUPLICATE_SEND',
          message: 'This draft has already been sent.',
          httpStatus: 409,
        });
      }

      if (row.status === 'SENDING') {
        throw new GmailError({
          code: 'SEND_IN_PROGRESS',
          message: 'A send attempt for this draft is already in progress.',
          httpStatus: 409,
        });
      }

      if (row.status === 'SEND_UNKNOWN') {
        throw new GmailError({
          code: 'SEND_OUTCOME_UNKNOWN',
          message:
            'A previous send attempt has an uncertain outcome. Reconcile before attempting any retry.',
          httpStatus: 409,
        });
      }

      // 3. Enforce content-hash integrity inside the atomic claim transaction
      const liveContentHash = computeDraftContentHash(
        row.recipient,
        row.subject,
        row.body_preview,
      );

      if (row.status === 'APPROVED') {
        if (!row.approved_content_hash || row.approved_content_hash !== liveContentHash) {
          throw new GmailError({
            code: 'APPROVAL_REQUIRED',
            message: 'Draft content changed after approval. Fresh approval is required before sending.',
            httpStatus: 403,
          });
        }
      }

      const contentHash = liveContentHash;

      const now = new Date().toISOString();
      const attemptId = crypto.randomUUID();
      const effectiveKey = params.idempotencyKey ?? row.send_idempotency_key;

      // 4. Conditional atomic state transition into SENDING
      const result = this.db
        .prepare(
          `UPDATE gmail_drafts SET
            status = 'SENDING',
            content_hash = ?,
            approved_content_hash = ?,
            approved_at = ?,
            send_attempt_id = ?,
            send_started_at = ?,
            send_idempotency_key = ?,
            last_error_code = NULL,
            last_error_message = NULL,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND account_id = ? AND status IN ('DRAFT', 'APPROVED', 'FAILED')`,
        )
        .run(
          contentHash,
          contentHash,
          now,
          attemptId,
          now,
          effectiveKey,
          now,
          row.id,
          accountId,
        );

      if (Number(result.changes) === 0) {
        throw new GmailError({
          code: 'SEND_IN_PROGRESS',
          message: 'Draft could not be claimed because its state changed concurrently.',
          httpStatus: 409,
        });
      }

      // 5. Persist send attempt record before external Gmail call
      this.db
        .prepare(
          `INSERT INTO gmail_send_attempts (
            id, draft_id, account_id, idempotency_key, status, started_at
          ) VALUES (?, ?, ?, ?, 'STARTED', ?)`,
        )
        .run(attemptId, row.id, accountId, effectiveKey, now);

      return {
        kind: 'claimed',
        draft: this.getDraftRecord(row.id)!,
        attemptId,
      };
    });
  }

  markSendSucceeded(params: {
    draftId: string;
    attemptId: string | null;
    sentMessageId: string;
    reconciled?: boolean;
  }): GmailDraftRecord {
    return this.inTransaction(() => {
      const row = this.getDraftRowOrThrow(params.draftId);
      if (row.status === 'SENT') {
        return this.mapDraftRow(row);
      }
      if (!canTransitionDraft(row.status, 'SENT')) {
        throw new GmailError({
          code: 'INVALID_DRAFT_STATE',
          message: `Illegal draft transition from ${row.status} to SENT.`,
          httpStatus: 409,
        });
      }

      const now = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE gmail_drafts SET
            status = 'SENT',
            sent_at = ?,
            sent_message_id = ?,
            reconciled_at = ?,
            last_error_code = NULL,
            last_error_message = NULL,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND status IN ('SENDING', 'SEND_UNKNOWN')`,
        )
        .run(now, params.sentMessageId, params.reconciled ? now : row.reconciled_at, now, row.id);

      if (params.attemptId) {
        this.db
          .prepare(
            `UPDATE gmail_send_attempts SET
              status = 'SUCCEEDED',
              finished_at = ?,
              gmail_message_id = ?,
              error_code = NULL,
              error_message = NULL
            WHERE id = ?`,
          )
          .run(now, params.sentMessageId, params.attemptId);
      }

      return this.getDraftRecord(row.id)!;
    });
  }

  markSendFailed(params: {
    draftId: string;
    attemptId: string | null;
    errorCode: string;
    errorMessage: string;
    reconciled?: boolean;
  }): GmailDraftRecord {
    return this.inTransaction(() => {
      const row = this.getDraftRowOrThrow(params.draftId);
      // Never overwrite a successfully SENT draft!
      if (row.status === 'SENT') {
        return this.mapDraftRow(row);
      }
      if (!canTransitionDraft(row.status, 'FAILED')) {
        return this.mapDraftRow(row);
      }

      const now = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE gmail_drafts SET
            status = 'FAILED',
            reconciled_at = ?,
            last_error_code = ?,
            last_error_message = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND status IN ('SENDING', 'SEND_UNKNOWN')`,
        )
        .run(
          params.reconciled ? now : row.reconciled_at,
          params.errorCode,
          params.errorMessage.slice(0, 300),
          now,
          row.id,
        );

      if (params.attemptId) {
        this.db
          .prepare(
            `UPDATE gmail_send_attempts SET
              status = 'FAILED',
              finished_at = ?,
              error_code = ?,
              error_message = ?
            WHERE id = ?`,
          )
          .run(now, params.errorCode, params.errorMessage.slice(0, 300), params.attemptId);
      }

      return this.getDraftRecord(row.id)!;
    });
  }

  markSendUnknown(params: {
    draftId: string;
    attemptId: string | null;
    sentMessageId?: string | null;
    errorCode: string;
    errorMessage: string;
  }): GmailDraftRecord {
    return this.inTransaction(() => {
      const row = this.getDraftRowOrThrow(params.draftId);
      // Never overwrite a successfully SENT draft!
      if (row.status === 'SENT') {
        return this.mapDraftRow(row);
      }
      if (!canTransitionDraft(row.status, 'SEND_UNKNOWN')) {
        return this.mapDraftRow(row);
      }

      const now = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE gmail_drafts SET
            status = 'SEND_UNKNOWN',
            sent_message_id = COALESCE(?, sent_message_id),
            last_error_code = ?,
            last_error_message = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND status = 'SENDING'`,
        )
        .run(
          params.sentMessageId ?? null,
          params.errorCode,
          params.errorMessage.slice(0, 300),
          now,
          row.id,
        );

      if (params.attemptId) {
        this.db
          .prepare(
            `UPDATE gmail_send_attempts SET
              status = 'UNKNOWN',
              finished_at = ?,
              gmail_message_id = COALESCE(?, gmail_message_id),
              error_code = ?,
              error_message = ?
            WHERE id = ?`,
          )
          .run(
            now,
            params.sentMessageId ?? null,
            params.errorCode,
            params.errorMessage.slice(0, 300),
            params.attemptId,
          );
      }

      return this.getDraftRecord(row.id)!;
    });
  }

  updateDraftRecord(
    id: string,
    patch: Partial<{
      gmailMessageId: string | null;
      recipient: string;
      subject: string;
      bodyPreview: string;
      status: DraftStatus;
      approvedAt: string | null;
      sentAt: string | null;
      sentMessageId: string | null;
      sendIdempotencyKey: string | null;
    }>,
  ): GmailDraftRecord | null {
    return this.inTransaction(() => {
      const existing = this.getDraftRecord(id);
      if (!existing) return null;

      if (patch.status && !canTransitionDraft(existing.status, patch.status)) {
        throw new GmailError({
          code: 'INVALID_DRAFT_STATE',
          message: `Illegal draft transition from ${existing.status} to ${patch.status}.`,
          httpStatus: 409,
        });
      }

      const contentChanged =
        (patch.recipient !== undefined && patch.recipient !== existing.recipient) ||
        (patch.subject !== undefined && patch.subject !== existing.subject) ||
        (patch.bodyPreview !== undefined && patch.bodyPreview !== existing.bodyPreview);

      if (contentChanged && !isEligibleForEdit(existing.status)) {
        throw new GmailError({
          code: existing.status === 'SENT' ? 'DUPLICATE_SEND' : 'INVALID_DRAFT_STATE',
          message: `Cannot edit a draft in status ${existing.status}.`,
          httpStatus: 409,
        });
      }

      const nextRecipient = patch.recipient ?? existing.recipient;
      const nextSubject = patch.subject ?? existing.subject;
      const nextBody = patch.bodyPreview ?? existing.bodyPreview;
      const nextContentHash = computeDraftContentHash(nextRecipient, nextSubject, nextBody);

      // Editing content always invalidates prior approval
      const nextStatus = contentChanged ? 'DRAFT' : (patch.status ?? existing.status);
      const nextApprovedAt = contentChanged
        ? null
        : patch.approvedAt !== undefined
          ? patch.approvedAt
          : existing.approvedAt;
      const nextApprovedHash = contentChanged ? null : existing.approvedContentHash;

      this.db
        .prepare(
          `UPDATE gmail_drafts SET
            gmail_message_id = ?,
            recipient = ?,
            subject = ?,
            body_preview = ?,
            content_hash = ?,
            approved_content_hash = ?,
            status = ?,
            approved_at = ?,
            sent_at = ?,
            sent_message_id = ?,
            send_idempotency_key = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND status = ?`,
        )
        .run(
          patch.gmailMessageId !== undefined ? patch.gmailMessageId : existing.gmailMessageId,
          nextRecipient,
          nextSubject,
          nextBody,
          nextContentHash,
          nextApprovedHash,
          nextStatus,
          nextApprovedAt,
          patch.sentAt !== undefined ? patch.sentAt : existing.sentAt,
          patch.sentMessageId !== undefined ? patch.sentMessageId : existing.sentMessageId,
          patch.sendIdempotencyKey !== undefined
            ? patch.sendIdempotencyKey
            : existing.sendIdempotencyKey,
          new Date().toISOString(),
          id,
          existing.status,
        );

      return this.getDraftRecord(id);
    });
  }

  isSentMessageLinkedToAnotherDraft(sentMessageId: string, excludeDraftId: string): boolean {
    const row = this.db
      .prepare('SELECT id FROM gmail_drafts WHERE sent_message_id = ? AND id != ? LIMIT 1')
      .get(sentMessageId, excludeDraftId) as unknown as { id: string } | undefined;
    return Boolean(row);
  }

  getSendAttempts(draftId: string): GmailSendAttemptRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM gmail_send_attempts WHERE draft_id = ? ORDER BY started_at DESC')
      .all(draftId) as unknown as AttemptRow[];

    return rows.map((r) => ({
      id: r.id,
      draftId: r.draft_id,
      accountId: r.account_id,
      idempotencyKey: r.idempotency_key,
      status: r.status,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
      gmailMessageId: r.gmail_message_id,
      errorCode: r.error_code,
      errorMessage: r.error_message,
    }));
  }

  logAudit(params: {
    actionType: string;
    resourceType: string;
    resourceId?: string | null;
    sessionId?: string | null;
    status: string;
    details?: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        `INSERT INTO action_audit_log (
          action_type, resource_type, resource_id, session_id, status, details_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        params.actionType,
        params.resourceType,
        params.resourceId ?? null,
        params.sessionId ?? null,
        params.status,
        params.details ? JSON.stringify(params.details) : null,
        new Date().toISOString(),
      );
  }

  private getDraftRowOrThrow(id: string): DraftRow {
    const row = this.db
      .prepare('SELECT * FROM gmail_drafts WHERE id = ?')
      .get(id) as unknown as DraftRow | undefined;

    if (!row) {
      throw new GmailError({
        code: 'DRAFT_NOT_FOUND',
        message: `Draft not found: ${id}`,
        httpStatus: 404,
      });
    }
    return row;
  }

  private mapDraftRow(row: DraftRow): GmailDraftRecord {
    return {
      id: row.id,
      accountId: row.account_id,
      sessionId: row.session_id,
      gmailDraftId: row.gmail_draft_id,
      gmailMessageId: row.gmail_message_id,
      recipient: row.recipient,
      subject: row.subject,
      bodyPreview: row.body_preview,
      contentHash: row.content_hash,
      approvedContentHash: row.approved_content_hash,
      status: row.status,
      approvedAt: row.approved_at,
      sendAttemptId: row.send_attempt_id,
      sendStartedAt: row.send_started_at,
      sentAt: row.sent_at,
      sentMessageId: row.sent_message_id,
      sendIdempotencyKey: row.send_idempotency_key,
      lastErrorCode: row.last_error_code,
      lastErrorMessage: row.last_error_message,
      reconciledAt: row.reconciled_at,
      version: row.version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private inTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
