import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { CalendarError } from '../src/modules/calendar/calendar.errors.js';
import { CalendarOAuthService } from '../src/modules/calendar/calendar.oauth.js';
import { CalendarStore } from '../src/modules/calendar/calendar.store.js';
import { CALENDAR_OAUTH_SCOPES } from '../src/modules/calendar/calendar.types.js';
import { GmailStore } from '../src/modules/gmail/gmail.store.js';
import { GMAIL_OAUTH_SCOPES } from '../src/modules/gmail/gmail.types.js';
import { encryptSecret } from '../src/utils/crypto.js';

const TEST_ENC_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createHarness(fetchImpl?: typeof fetch, configured = true) {
  const db = openDatabase(':memory:');
  const store = new CalendarStore(db);
  const oauth = new CalendarOAuthService({
    clientId: configured ? 'cal-client-id' : '',
    clientSecret: configured ? 'cal-client-secret' : '',
    redirectUrl: configured ? 'http://localhost:3000/api/calendar/auth/callback' : '',
    encryptionKey: configured ? TEST_ENC_KEY : '',
    store,
    fetchImpl,
  });
  return { db, store, oauth };
}

function getAuditActions(db: ReturnType<typeof openDatabase>): string[] {
  const rows = db
    .prepare('SELECT action_type, status FROM action_audit_log ORDER BY id ASC')
    .all() as Array<{ action_type: string; status: string }>;
  return rows.map((r) => `${r.action_type}:${r.status}`);
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('Google Calendar OAuth Phase 1', () => {
  it('generates minimal-scope offline auth URL and validates single-use CSRF state', async () => {
    const h = createHarness(async (input) => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) {
        return jsonRes(200, {
          access_token: 'cal-access-1',
          refresh_token: 'cal-refresh-1',
          expires_in: 3600,
          scope: CALENDAR_OAUTH_SCOPES.join(' '),
        });
      }
      return jsonRes(200, { email: 'student@university.edu' });
    });

    const { url, state, scopes } = h.oauth.createAuthorizationUrl();
    assert.ok(url.includes('accounts.google.com/o/oauth2/v2/auth'));
    assert.ok(url.includes('access_type=offline'));
    assert.ok(url.includes('prompt=consent'));
    assert.deepEqual(scopes, [...CALENDAR_OAUTH_SCOPES]);
    assert.ok(!url.includes('gmail'));

    // Invalid state rejected and audited
    await assert.rejects(
      () => h.oauth.handleCallback('code-1', 'bad-state'),
      (err: unknown) => err instanceof CalendarError && err.code === 'CALENDAR_OAUTH_INVALID_STATE',
    );
    assert.ok(getAuditActions(h.db).includes('CALENDAR_CONNECT:REJECTED_INVALID_STATE'));

    // Valid state succeeds and stores AES-256-GCM encrypted tokens
    const status = await h.oauth.handleCallback('code-1', state);
    assert.equal(status.connected, true);
    assert.equal(status.email, 'student@university.edu');
    assert.ok(!JSON.stringify(status).includes('cal-access-1'));
    assert.ok(!JSON.stringify(status).includes('cal-refresh-1'));

    const rawConn = h.store.getConnection();
    assert.ok(rawConn && !rawConn.accessTokenEnc.includes('cal-access-1'));
    assert.ok(rawConn?.refreshTokenEnc && !rawConn.refreshTokenEnc.includes('cal-refresh-1'));

    // Replayed state rejected (single-use)
    await assert.rejects(
      () => h.oauth.handleCallback('code-1', state),
      (err: unknown) => err instanceof CalendarError && err.code === 'CALENDAR_OAUTH_INVALID_STATE',
    );
    h.db.close();
  });

  it('keeps Calendar OAuth state and connections strictly isolated from Gmail', () => {
    const db = openDatabase(':memory:');
    const gmailStore = new GmailStore(db);
    const calStore = new CalendarStore(db);

    gmailStore.saveOAuthState('gmail-only-state', new Date(Date.now() + 60_000).toISOString());
    assert.equal(calStore.consumeOAuthState('gmail-only-state'), false);

    gmailStore.saveConnection({
      email: 'gmail@uni.edu',
      scopes: [...GMAIL_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('gmail-access', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('gmail-refresh', TEST_ENC_KEY),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'connected',
    });

    assert.equal(calStore.getConnection(), null);
    calStore.saveConnection({
      email: 'cal@uni.edu',
      scopes: [...CALENDAR_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('cal-access', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('cal-refresh', TEST_ENC_KEY),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'connected',
    });

    calStore.deleteConnection();
    assert.equal(calStore.getConnection(), null);
    assert.equal(gmailStore.getConnection()?.email, 'gmail@uni.edu');
    db.close();
  });

  it('refreshes expired token and marks connection revoked on invalid_grant', async () => {
    let call = 0;
    const h = createHarness(async () => {
      call++;
      if (call === 1) {
        return jsonRes(200, { access_token: 'cal-refreshed-1', expires_in: 3600 });
      }
      return jsonRes(400, { error: 'invalid_grant', error_description: 'Token revoked' });
    });

    h.store.saveConnection({
      email: 'student@university.edu',
      scopes: [...CALENDAR_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('expired-cal', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('refresh-cal', TEST_ENC_KEY),
      expiresAt: new Date(Date.now() - 5000).toISOString(),
      status: 'connected',
    });

    const refreshed = await h.oauth.getValidAccessToken();
    assert.equal(refreshed, 'cal-refreshed-1');
    assert.ok(getAuditActions(h.db).includes('CALENDAR_TOKEN_REFRESH:SUCCESS'));

    h.store.saveConnection({
      email: 'student@university.edu',
      scopes: [...CALENDAR_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('expired-cal-2', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('revoked-cal', TEST_ENC_KEY),
      expiresAt: new Date(Date.now() - 5000).toISOString(),
      status: 'connected',
    });

    await assert.rejects(
      () => h.oauth.getValidAccessToken(),
      (err: unknown) => err instanceof CalendarError && err.code === 'CALENDAR_OAUTH_TOKEN_REVOKED',
    );
    assert.equal(h.store.getConnection()?.status, 'revoked');
    assert.ok(getAuditActions(h.db).includes('CALENDAR_TOKEN_REFRESH:REVOKED'));
    h.db.close();
  });

  it('serves /api/calendar/status and /api/calendar/disconnect without exposing tokens', async () => {
    let revokedRemote = false;
    const h = createHarness(async (input) => {
      if (String(input).includes('oauth2.googleapis.com/revoke')) {
        revokedRemote = true;
        return new Response('', { status: 200 });
      }
      return jsonRes(200, {});
    });

    h.store.saveConnection({
      email: 'student@university.edu',
      scopes: [...CALENDAR_OAUTH_SCOPES],
      accessTokenEnc: encryptSecret('secret-access-token', TEST_ENC_KEY),
      refreshTokenEnc: encryptSecret('secret-refresh-token', TEST_ENC_KEY),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'connected',
    });

    const app = createApp({ calendarOAuth: h.oauth });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          h.db.close();
          resolve();
        });
      });

    const statusRes = await fetch(`${baseUrl}/api/calendar/status`);
    const statusText = await statusRes.text();
    const statusBody = JSON.parse(statusText) as {
      success: boolean;
      data: { connected: boolean; status: string; email: string };
    };
    assert.equal(statusRes.status, 200);
    assert.equal(statusBody.data.connected, true);
    assert.equal(statusBody.data.email, 'student@university.edu');
    assert.ok(!statusText.includes('secret-access-token'));
    assert.ok(!statusText.includes('secret-refresh-token'));

    const disconnectRes = await fetch(`${baseUrl}/api/calendar/disconnect`, { method: 'POST' });
    const disconnectBody = (await disconnectRes.json()) as {
      success: boolean;
      data: { connected: boolean; status: string };
    };
    assert.equal(disconnectRes.status, 200);
    assert.equal(revokedRemote, true);
    assert.equal(disconnectBody.data.connected, false);
    assert.equal(disconnectBody.data.status, 'disconnected');
    assert.ok(getAuditActions(h.db).includes('CALENDAR_DISCONNECT:SUCCESS'));
  });

  it('reports not_configured when Calendar OAuth env vars are missing', () => {
    const h = createHarness(undefined, false);
    const status = h.oauth.getConnectionStatus();
    assert.equal(status.configured, false);
    assert.equal(status.connected, false);
    assert.equal(status.status, 'not_configured');
    assert.throws(
      () => h.oauth.createAuthorizationUrl(),
      (err: unknown) => err instanceof CalendarError && err.code === 'CALENDAR_NOT_CONFIGURED',
    );
    h.db.close();
  });
});
