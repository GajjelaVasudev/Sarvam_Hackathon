import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { DraftStatus, GmailDraftRecord } from './gmail.types.js';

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
  session_id: string | null;
  gmail_draft_id: string;
  gmail_message_id: string | null;
  recipient: string;
  subject: string;
  body_preview: string;
  status: DraftStatus;
  approved_at: string | null;
  sent_at: string | null;
  sent_message_id: string | null;
  send_idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export class GmailStore {
  constructor(private readonly db: DatabaseSync) {}

  saveOAuthState(state: string, expiresAtIso: string): void {
    this.db
      .prepare('INSERT INTO oauth_states (state, expires_at, created_at) VALUES (?, ?, ?)')
      .run(state, expiresAtIso, new Date().toISOString());
  }

  consumeOAuthState(state: string): boolean {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const row = this.db
        .prepare('SELECT state, expires_at FROM oauth_states WHERE state = ?')
        .get(state) as unknown as { state: string; expires_at: string } | undefined;

      this.db.prepare('DELETE FROM oauth_states WHERE state = ? OR expires_at < ?').run(state, now);
      this.db.exec('COMMIT;');

      if (!row) return false;
      return row.expires_at >= now;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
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
    sessionId?: string | null;
    gmailDraftId: string;
    gmailMessageId: string | null;
    recipient: string;
    subject: string;
    bodyPreview: string;
  }): GmailDraftRecord {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO gmail_drafts (
          id, session_id, gmail_draft_id, gmail_message_id, recipient,
          subject, body_preview, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
      )
      .run(
        id,
        params.sessionId ?? null,
        params.gmailDraftId,
        params.gmailMessageId,
        params.recipient,
        params.subject,
        params.bodyPreview,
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

  findDraftBySendIdempotencyKey(key: string): GmailDraftRecord | null {
    const row = this.db
      .prepare('SELECT * FROM gmail_drafts WHERE send_idempotency_key = ?')
      .get(key) as unknown as DraftRow | undefined;
    return row ? this.mapDraftRow(row) : null;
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
    const existing = this.getDraftRecord(id);
    if (!existing) return null;

    this.db
      .prepare(
        `UPDATE gmail_drafts SET
          gmail_message_id = ?,
          recipient = ?,
          subject = ?,
          body_preview = ?,
          status = ?,
          approved_at = ?,
          sent_at = ?,
          sent_message_id = ?,
          send_idempotency_key = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .run(
        patch.gmailMessageId !== undefined ? patch.gmailMessageId : existing.gmailMessageId,
        patch.recipient ?? existing.recipient,
        patch.subject ?? existing.subject,
        patch.bodyPreview ?? existing.bodyPreview,
        patch.status ?? existing.status,
        patch.approvedAt !== undefined ? patch.approvedAt : existing.approvedAt,
        patch.sentAt !== undefined ? patch.sentAt : existing.sentAt,
        patch.sentMessageId !== undefined ? patch.sentMessageId : existing.sentMessageId,
        patch.sendIdempotencyKey !== undefined
          ? patch.sendIdempotencyKey
          : existing.sendIdempotencyKey,
        new Date().toISOString(),
        id,
      );

    return this.getDraftRecord(id);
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

  private mapDraftRow(row: DraftRow): GmailDraftRecord {
    return {
      id: row.id,
      sessionId: row.session_id,
      gmailDraftId: row.gmail_draft_id,
      gmailMessageId: row.gmail_message_id,
      recipient: row.recipient,
      subject: row.subject,
      bodyPreview: row.body_preview,
      status: row.status,
      approvedAt: row.approved_at,
      sentAt: row.sent_at,
      sentMessageId: row.sent_message_id,
      sendIdempotencyKey: row.send_idempotency_key,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
