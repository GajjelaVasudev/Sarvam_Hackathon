import crypto from 'node:crypto';
import { decryptSecret, encryptSecret } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';
import { CalendarError } from './calendar.errors.js';
import { CalendarStore } from './calendar.store.js';
import { CALENDAR_OAUTH_SCOPES, type CalendarConnectionStatus } from './calendar.types.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

const STATE_TTL_MS = 10 * 60 * 1000;
const EXPIRY_BUFFER_MS = 60 * 1000;

export interface CalendarOAuthOptions {
  clientId: string;
  clientSecret: string;
  redirectUrl: string;
  encryptionKey: string;
  store: CalendarStore;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface TokenResponsePayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

export class CalendarOAuthService {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUrl: string;
  private readonly encryptionKey: string;
  private readonly store: CalendarStore;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: CalendarOAuthOptions) {
    this.clientId = options.clientId.trim();
    this.clientSecret = options.clientSecret.trim();
    this.redirectUrl = options.redirectUrl.trim();
    this.encryptionKey = options.encryptionKey.trim();
    this.store = options.store;
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  public isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.redirectUrl && this.encryptionKey);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new CalendarError({
        code: 'CALENDAR_NOT_CONFIGURED',
        message:
          'Google Calendar OAuth is not configured. Set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_CALENDAR_REDIRECT_URL, and TOKEN_ENCRYPTION_KEY.',
        httpStatus: 503,
      });
    }
  }

  getConnectionStatus(): CalendarConnectionStatus {
    if (!this.isConfigured()) {
      return {
        configured: false,
        connected: false,
        status: 'not_configured',
        email: null,
        scopes: [],
        expiresAt: null,
      };
    }

    const conn = this.store.getConnection();
    if (!conn) {
      return {
        configured: true,
        connected: false,
        status: 'disconnected',
        email: null,
        scopes: [],
        expiresAt: null,
      };
    }

    return {
      configured: true,
      connected: conn.status === 'connected',
      status: conn.status,
      email: conn.email,
      scopes: conn.scopes,
      expiresAt: conn.expiresAt,
    };
  }

  createAuthorizationUrl(): { url: string; state: string; scopes: string[] } {
    this.assertConfigured();

    const state = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + STATE_TTL_MS).toISOString();
    this.store.saveOAuthState(state, expiresAt);

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUrl,
      response_type: 'code',
      scope: CALENDAR_OAUTH_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state,
    });

    return {
      url: `${GOOGLE_AUTH_URL}?${params.toString()}`,
      state,
      scopes: [...CALENDAR_OAUTH_SCOPES],
    };
  }

  async handleCallback(code: string, state: string): Promise<CalendarConnectionStatus> {
    this.assertConfigured();

    if (!state || !this.store.consumeOAuthState(state)) {
      this.store.logAudit({
        actionType: 'CALENDAR_CONNECT',
        resourceType: 'calendar_connection',
        resourceId: 'default',
        status: 'REJECTED_INVALID_STATE',
      });
      throw new CalendarError({
        code: 'CALENDAR_OAUTH_INVALID_STATE',
        message: 'Invalid or expired Google Calendar OAuth state parameter.',
        httpStatus: 400,
      });
    }

    if (!code.trim()) {
      throw new CalendarError({
        code: 'BAD_REQUEST',
        message: 'Missing OAuth authorization code.',
        httpStatus: 400,
      });
    }

    const tokenPayload = await this.requestToken(
      new URLSearchParams({
        code: code.trim(),
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUrl,
        grant_type: 'authorization_code',
      }),
    );

    if (!tokenPayload.access_token) {
      throw new CalendarError({
        code: 'CALENDAR_AUTH_ERROR',
        message: 'Google Calendar OAuth token exchange did not return an access token.',
        httpStatus: 502,
      });
    }

    const email = await this.fetchAccountEmail(tokenPayload.access_token);
    const scopes = tokenPayload.scope
      ? tokenPayload.scope.split(/\s+/).filter(Boolean)
      : [...CALENDAR_OAUTH_SCOPES];
    const expiresAt = tokenPayload.expires_in
      ? new Date(Date.now() + tokenPayload.expires_in * 1000).toISOString()
      : null;

    this.store.saveConnection({
      email,
      scopes,
      accessTokenEnc: encryptSecret(tokenPayload.access_token, this.encryptionKey),
      refreshTokenEnc: tokenPayload.refresh_token
        ? encryptSecret(tokenPayload.refresh_token, this.encryptionKey)
        : null,
      expiresAt,
      status: 'connected',
    });

    this.store.logAudit({
      actionType: 'CALENDAR_CONNECT',
      resourceType: 'calendar_connection',
      resourceId: 'default',
      status: 'SUCCESS',
      details: { email, scopes },
    });

    logger.info('Google Calendar account connected', { email, scopeCount: scopes.length });
    return this.getConnectionStatus();
  }

  async getValidAccessToken(): Promise<string> {
    this.assertConfigured();

    const conn = this.store.getConnection();
    if (!conn || conn.status !== 'connected') {
      throw new CalendarError({
        code:
          conn?.status === 'revoked' ? 'CALENDAR_OAUTH_TOKEN_REVOKED' : 'CALENDAR_NOT_CONNECTED',
        message:
          conn?.status === 'revoked'
            ? 'Google Calendar authorization was revoked. Please reconnect Google Calendar.'
            : 'Google Calendar is not connected. Authorize your Google account first.',
        httpStatus: 401,
      });
    }

    const isExpiredOrSoon =
      conn.expiresAt !== null && new Date(conn.expiresAt).getTime() <= Date.now() + EXPIRY_BUFFER_MS;

    if (!isExpiredOrSoon) {
      return decryptSecret(conn.accessTokenEnc, this.encryptionKey);
    }

    if (!conn.refreshTokenEnc) {
      this.store.updateConnectionStatus('revoked');
      throw new CalendarError({
        code: 'CALENDAR_OAUTH_TOKEN_REVOKED',
        message:
          'Google Calendar access token expired and no refresh token is available. Reconnect Google Calendar.',
        httpStatus: 401,
      });
    }

    const refreshToken = decryptSecret(conn.refreshTokenEnc, this.encryptionKey);
    const refreshed = await this.requestToken(
      new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      true,
    );

    if (!refreshed.access_token) {
      this.store.updateConnectionStatus('error');
      throw new CalendarError({
        code: 'CALENDAR_AUTH_ERROR',
        message: 'Failed to refresh Google Calendar access token.',
        httpStatus: 401,
      });
    }

    const expiresAt = refreshed.expires_in
      ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
      : null;

    this.store.saveConnection({
      email: conn.email,
      scopes: refreshed.scope ? refreshed.scope.split(/\s+/).filter(Boolean) : conn.scopes,
      accessTokenEnc: encryptSecret(refreshed.access_token, this.encryptionKey),
      refreshTokenEnc: refreshed.refresh_token
        ? encryptSecret(refreshed.refresh_token, this.encryptionKey)
        : conn.refreshTokenEnc,
      expiresAt,
      status: 'connected',
    });

    this.store.logAudit({
      actionType: 'CALENDAR_TOKEN_REFRESH',
      resourceType: 'calendar_connection',
      resourceId: 'default',
      status: 'SUCCESS',
    });

    logger.info('Refreshed Google Calendar OAuth access token');
    return refreshed.access_token;
  }

  async disconnect(): Promise<void> {
    const conn = this.store.getConnection();
    if (!conn) return;

    let remoteRevoked = false;
    if (this.encryptionKey) {
      try {
        const tokenToRevoke = conn.refreshTokenEnc
          ? decryptSecret(conn.refreshTokenEnc, this.encryptionKey)
          : decryptSecret(conn.accessTokenEnc, this.encryptionKey);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        try {
          const res = await this.fetchImpl(GOOGLE_REVOKE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: tokenToRevoke }).toString(),
            signal: controller.signal,
          });
          remoteRevoked = res.ok;
        } finally {
          clearTimeout(timer);
        }
      } catch {
        logger.warn('Best-effort Google Calendar token revoke failed during disconnect');
      }
    }

    this.store.deleteConnection();
    this.store.logAudit({
      actionType: 'CALENDAR_DISCONNECT',
      resourceType: 'calendar_connection',
      resourceId: 'default',
      status: 'SUCCESS',
      details: { remoteRevoked },
    });
  }

  private async requestToken(
    body: URLSearchParams,
    isRefresh = false,
  ): Promise<TokenResponsePayload> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => ({}))) as TokenResponsePayload;

      if (!response.ok) {
        if (payload.error === 'invalid_grant' && isRefresh) {
          this.store.updateConnectionStatus('revoked');
          this.store.logAudit({
            actionType: 'CALENDAR_TOKEN_REFRESH',
            resourceType: 'calendar_connection',
            resourceId: 'default',
            status: 'REVOKED',
          });
          throw new CalendarError({
            code: 'CALENDAR_OAUTH_TOKEN_REVOKED',
            message:
              'Google Calendar OAuth refresh token was revoked or expired. Please reconnect Google Calendar.',
            httpStatus: 401,
            providerStatus: response.status,
          });
        }

        throw new CalendarError({
          code: 'CALENDAR_AUTH_ERROR',
          message: payload.error_description || 'Google Calendar OAuth token request failed.',
          httpStatus: response.status === 400 ? 400 : 502,
          providerStatus: response.status,
        });
      }

      return payload;
    } catch (err) {
      if (err instanceof CalendarError) throw err;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new CalendarError({
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Google Calendar OAuth request timed out.'
          : 'Network error while communicating with Google OAuth.',
        httpStatus: isAbort ? 504 : 502,
        cause: err,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchAccountEmail(accessToken: string): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await this.fetchImpl(GOOGLE_USERINFO_URL, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { email?: string };
        return data.email ?? null;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return null;
    }
  }
}
