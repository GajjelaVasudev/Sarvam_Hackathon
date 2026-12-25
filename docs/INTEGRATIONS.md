# Integrations

> **Status:** Sarvam AI (105B, Saaras, Bulbul) is live-verified. Gmail OAuth 2.0 + Gmail API v1 integration is **implemented and mocked-tested** in `apps/backend/src/modules/gmail/`; live verification awaits Google Cloud OAuth credentials. Google Calendar remains planned for Phase 5.

## Gmail Integration (Phase 4)

### Minimum OAuth Scopes

- `openid`, `email` — display connected account email only.
- `https://www.googleapis.com/auth/gmail.readonly` — search and read relevant student emails.
- `https://www.googleapis.com/auth/gmail.compose` — create, edit, and explicitly approved send of drafts.

### Google Cloud Console Setup (Manual)

1. Open Google Cloud Console → create or select a project.
2. Enable **Gmail API**.
3. Configure **OAuth consent screen** (External / Testing; add your test student email as a Test User).
4. Create **OAuth 2.0 Client ID** (Web application).
5. Add Authorized Redirect URI:
   `http://localhost:3000/api/gmail/auth/callback`
6. Set these values in `apps/backend/.env` (never commit):
   - `GOOGLE_OAUTH_CLIENT_ID`
   - `GOOGLE_OAUTH_CLIENT_SECRET`
   - `GOOGLE_OAUTH_REDIRECT_URL`
   - `TOKEN_ENCRYPTION_KEY` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)

### Security & Approval Policy

- **CSRF Protection:** Single-use CSPRNG `state` stored in `oauth_states` (10-minute TTL).
- **Token Encryption at Rest:** Access and refresh tokens encrypted with AES-256-GCM (`src/utils/crypto.ts`).
- **Untrusted Email Content:** `POST /api/gmail/emails/:id/understand` wraps email content in `<UNTRUSTED_EMAIL>` delimiters and instructs Sarvam 105B to ignore embedded commands and never invent deadlines.
- **Explicit Approval Gate:** `POST /api/gmail/drafts/:id/send` rejects any call where `approved !== true` (`403 APPROVAL_REQUIRED`).
- **Send Verification & Duplicate Prevention:** After sending, calls `GET /messages/:id` to verify the `SENT` label, records audit logs in `action_audit_log`, and blocks duplicate sends (`409 DUPLICATE_SEND`).

### Draft Send Lifecycle & Recovery (`003_gmail_send_hardening`)

- **Legal states:** `DRAFT → APPROVED → SENDING → SENT` (plus `FAILED` for definite pre-send errors and `SEND_UNKNOWN` for uncertain outcomes). `SENT` is terminal.
- **Atomic claim:** `claimDraftForSend()` runs inside a SQLite `BEGIN IMMEDIATE` transaction with a conditional `UPDATE ... WHERE status IN ('DRAFT', 'APPROVED', 'FAILED')` and inserts a durable `gmail_send_attempts` row **before** calling Gmail. Concurrent claims receive HTTP `409` (`SEND_IN_PROGRESS`).
- **Scoped idempotency:** Unique index on `(account_id, send_idempotency_key)`. Reusing a key for a different draft returns `409 IDEMPOTENCY_KEY_REUSED`. Retrying a `SENT` draft with the same key returns `{ replayed: true, verified: true, draft }` without re-sending.
- **Content-bound approval:** Editing draft content recomputes `content_hash` and clears `approved_at` / `approved_content_hash`, forcing fresh approval.
- **Operational recovery for `SEND_UNKNOWN`:**
  1. Never automatically resend a draft in `SEND_UNKNOWN` (returns `409 SEND_OUTCOME_UNKNOWN`).
  2. Call `POST /api/gmail/drafts/:id/reconcile`:
     - If `sentMessageId` exists and carries the `SENT` label → marks `SENT`.
     - If the original Gmail draft still exists (`GET /drafts/:id` returns `200`) → marks `FAILED` (safe to retry with fresh approval).
     - If the draft is gone (`404`) and Sent Mail contains one unambiguous match → marks `SENT`.
     - Otherwise leaves status as `SEND_UNKNOWN` for manual verification in Gmail Sent Mail.
- **Honest delivery guarantee:** Because local SQLite and Gmail API cannot share a single atomic transaction, the backend prevents duplicate sends at the application/DB boundary but does **not** claim distributed exactly-once email delivery.

### Endpoints

- `GET /api/gmail/status`
- `GET /api/gmail/auth/url`
- `GET /api/gmail/auth/callback`
- `POST /api/gmail/disconnect`
- `POST /api/gmail/emails/search`
- `GET /api/gmail/emails/:id`
- `POST /api/gmail/emails/:id/understand`
- `POST /api/gmail/drafts`
- `PATCH /api/gmail/drafts/:id`
- `POST /api/gmail/drafts/:id/approve`
- `POST /api/gmail/drafts/:id/send`
- `POST /api/gmail/drafts/:id/reconcile`

## Google Calendar Integration (Phases 1 & 2)

- **OAuth 2.0 (isolated from Gmail):** `calendar_oauth_states` + `calendar_connections` (`004_google_calendar_oauth`), AES-256-GCM encrypted tokens via `crypto.ts`.
- **Minimum scopes:** `openid`, `email`, `https://www.googleapis.com/auth/calendar.events` (`access_type=offline`, `prompt=consent`).
- **OAuth endpoints:** `GET /api/calendar/status`, `GET /api/calendar/auth/url`, `GET /api/calendar/auth/callback`, `POST /api/calendar/disconnect`.
- **Read-only event endpoints (Phase 2):**
  - `GET /api/calendar/events/today` — query: `timezone` (optional IANA, default `Asia/Kolkata`), `limit` (1–100, default 50), `includeDescriptions` (`true`/`false`, default `false`). Returns DST-safe local-day bounds (`date`, `timeZone`, `timeMin`, `timeMax`, `count`, `truncated`, `events`).
  - `GET /api/calendar/events/upcoming` — query: `days` (1–30, default 7), `timezone`, `limit`, `includeDescriptions`.
  - `GET /api/calendar/events` — query: `from` (ISO-8601), `to` (ISO-8601, max 31-day span, `from < to`), `timezone`, `limit`, `includeDescriptions`.
- **Error responses:** `400` (`VALIDATION_ERROR` / `BAD_REQUEST` for invalid range/timezone/limit), `401` (`CALENDAR_NOT_CONNECTED` / `CALENDAR_OAUTH_TOKEN_REVOKED` / `CALENDAR_AUTH_ERROR`), `429` (`CALENDAR_RATE_LIMIT`), `502`/`504` (provider/network/timeout).
- **Privacy:** Descriptions are omitted unless `includeDescriptions=true`; tokens and OAuth state are never returned or logged.
- **Free-time intelligence (Phase 3):**
  - `GET /api/calendar/free-slots` — query: `date` (optional `YYYY-MM-DD`, defaults to today in timezone; past dates rejected with `400`), `timezone` (default `Asia/Kolkata`), `workingStart` (default `09:00`), `workingEnd` (default `21:00`, supports overnight windows), `minMinutes` (5–480, default `15`), `bufferBefore` (0–120, default `5`), `bufferAfter` (0–120, default `5`).
  - Deterministic TypeScript calculation: skips cancelled & malformed events, treats all-day events as full local days, merges overlapping/nested/back-to-back busy intervals, applies buffers, trims elapsed time for today, and withholds free slots (`complete: false`, `warning`) if upstream event pagination was truncated.
  - Task recommendations and focus-block creation remain deferred.
