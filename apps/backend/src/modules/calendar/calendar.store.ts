import type { DatabaseSync } from 'node:sqlite';

export interface StoredCalendarConnection {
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

export class CalendarStore {
  constructor(private readonly db: DatabaseSync) {}

  saveOAuthState(state: string, expiresAtIso: string): void {
    this.db
      .prepare('INSERT INTO calendar_oauth_states (state, expires_at, created_at) VALUES (?, ?, ?)')
      .run(state, expiresAtIso, new Date().toISOString());
  }

  consumeOAuthState(state: string): boolean {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const row = this.db
        .prepare('SELECT state, expires_at FROM calendar_oauth_states WHERE state = ?')
        .get(state) as unknown as { state: string; expires_at: string } | undefined;

      this.db
        .prepare('DELETE FROM calendar_oauth_states WHERE state = ? OR expires_at < ?')
        .run(state, now);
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
  }): StoredCalendarConnection {
    const id = params.id ?? 'default';
    const now = new Date().toISOString();
    const existing = this.getConnection(id);
    const connectedAt = existing?.connectedAt ?? now;
    const refreshTokenEnc = params.refreshTokenEnc ?? existing?.refreshTokenEnc ?? null;

    this.db
      .prepare(
        `INSERT INTO calendar_connections (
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

  getConnection(id = 'default'): StoredCalendarConnection | null {
    const row = this.db
      .prepare('SELECT * FROM calendar_connections WHERE id = ?')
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
      .prepare('UPDATE calendar_connections SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), id);
  }

  deleteConnection(id = 'default'): void {
    this.db.prepare('DELETE FROM calendar_connections WHERE id = ?').run(id);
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
}
