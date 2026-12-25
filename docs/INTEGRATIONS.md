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
- `POST /api/gmail/drafts/:id/send`

## Planned: Google Calendar API (Phase 5)

Will follow the same OAuth 2.0, encrypted token storage, explicit approval gate, and post-action verification requirements.
