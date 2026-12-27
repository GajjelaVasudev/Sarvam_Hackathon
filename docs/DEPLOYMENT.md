# Deployment Guide (Railway)

> **Status:** Backend is structurally prepared for Railway deployment (`apps/backend/railway.json`, `0.0.0.0` binding, `PORT`, graceful `SIGTERM`/`SIGINT`, `/health`, rate limiting). **Not deployed yet** — requires explicit manual setup in Railway.

## Required Environment Variables

Set these in the Railway service dashboard (**never commit real values**):

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | `development` | Set to `production` |
| `PORT` | Auto (Railway) | `3000` | HTTP port injected by Railway |
| `HOST` | No | `0.0.0.0` | Explicit container bind address |
| `CORS_ORIGIN` | Recommended | `*` | Comma-separated allowed origins in prod |
| `AI_RATE_LIMIT_MAX` | No | `60` | Max AI requests per window per IP |
| `AI_RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window in milliseconds |
| `SARVAM_API_KEY` | **Yes** | `""` | Server-side Sarvam AI key (never expose to mobile) |
| `SARVAM_MODEL` | No | `sarvam-105b` | Chat completion model |
| `SAARAS_MODEL` | No | `saaras:v4` | Speech-to-text model |
| `BULBUL_MODEL` | No | `bulbul:v3` | Text-to-speech model |
| `SQLITE_DB_PATH` | Yes (while SQLite active) | `./data/companion.sqlite` | Mount a persistent Railway volume at `/data` and set `/data/companion.sqlite` |
| `TOKEN_ENCRYPTION_KEY` | Required for OAuth | `""` | 32-byte key for AES-256-GCM encryption of Google tokens |
| `GOOGLE_OAUTH_CLIENT_ID` | Optional | `""` | Google OAuth client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Optional | `""` | Google OAuth client secret |
| `GOOGLE_OAUTH_REDIRECT_URL` | Optional | `""` | HTTPS Gmail callback URL on Railway domain |
| `GOOGLE_CALENDAR_REDIRECT_URL` | Optional | `""` | HTTPS Calendar callback URL on Railway domain |

## Why a Persistent Volume Is Still Needed Today

While the **target** architecture is local-first (personal tasks, steps, sessions, progress, and interventions stored on-device), the current backend still persists:
- `tasks`, `task_steps`, `sessions`, `session_progress`, `stuck_interventions`, `recommendation_history`
- `gmail_connections`, `gmail_drafts`, `gmail_audit_log`, `calendar_connections`

Until personal productivity CRUD moves into Flutter local storage (e.g., Drift/SQLite), mount a small Railway Volume (e.g., `/data`) and set `SQLITE_DB_PATH=/data/companion.sqlite`.

## Railway Setup Steps (Manual)

1. Push the repository to GitHub (after review & approval).
2. Create a new Railway project → Deploy from GitHub repo.
3. Set **Root Directory** to `apps/backend` (picks up `apps/backend/railway.json`).
4. Add environment variables from the table above.
5. Attach a Volume mounted at `/data` and set `SQLITE_DB_PATH=/data/companion.sqlite`.
6. Update Google Cloud Console authorized redirect URIs to your Railway HTTPS URL.
7. Confirm `GET https://<your-service>.up.railway.app/health` returns `{ "success": true, "data": { "status": "ok" } }`.

## Building Flutter Against Each Environment

```powershell
# Local backend via USB reverse forwarding (physical phone)
adb reverse tcp:3000 tcp:3000
flutter build apk --debug --target-platform android-arm64 --dart-define=API_BASE_URL=http://127.0.0.1:3000

# Android emulator
flutter build apk --debug --dart-define=API_BASE_URL=http://10.0.2.2:3000

# Hosted HTTPS backend (production)
flutter build apk --release --target-platform android-arm64 --dart-define=API_BASE_URL=https://<your-railway-domain>
```
