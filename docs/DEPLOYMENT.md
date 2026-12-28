# Deployment Guide (Render)

> **Status:** Backend is configured for **Render** deployment (`render.yaml`, Node 22+, `0.0.0.0` binding, `PORT`, graceful `SIGTERM`/`SIGINT`, `/health`, rate limiting, and `/data` persistent disk for SQLite). **Not deployed yet** — requires manual setup in the Render dashboard.
>
> **Important:** The backend currently uses a shared single-user SQLite database (`U-006`). Use this hosted deployment for **private testing and hackathon demos only** — do not open it for unrestricted public multi-user sign-ups until local-first data migration and per-user isolation are implemented.

## Required Environment Variables

Configure these in the Render service **Environment** tab (**never commit real values**):

| Variable | Required | Default / Blueprint Value | Purpose |
| --- | --- | --- | --- |
| `NODE_VERSION` | **Yes** | `22.14.0` | Required for Node's built-in `node:sqlite` |
| `NODE_ENV` | Yes | `production` | Enables production runtime behavior |
| `PORT` | Auto (Render) | Injected by Render | HTTP port (`3000` fallback locally) |
| `HOST` | No | `0.0.0.0` | Explicit bind address for Render containers |
| `SQLITE_DB_PATH` | **Yes** | `/data/companion.sqlite` | Points SQLite inside the Render Persistent Disk |
| `CORS_ORIGIN` | Recommended | `*` | Comma-separated allowed origins (restrict for web clients) |
| `AI_RATE_LIMIT_MAX` | No | `60` | Max AI requests per window per IP |
| `AI_RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window in milliseconds |
| `SARVAM_API_KEY` | **Yes** | *Enter manually* | Server-side Sarvam AI key (never expose to mobile) |
| `SARVAM_MODEL` | No | `sarvam-105b` | Chat completion model |
| `SAARAS_MODEL` | No | `saaras:v4` | Speech-to-text model |
| `BULBUL_MODEL` | No | `bulbul:v3` | Text-to-speech model |
| `TOKEN_ENCRYPTION_KEY` | Required for OAuth | *Enter manually* | 32-byte key for AES-256-GCM encryption of Google tokens |
| `GOOGLE_OAUTH_CLIENT_ID` | Optional | *Enter manually* | Google OAuth client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Optional | *Enter manually* | Google OAuth client secret |
| `GOOGLE_OAUTH_REDIRECT_URL` | Optional | *Enter manually* | `https://<service>.onrender.com/api/gmail/auth/callback` |
| `GOOGLE_CALENDAR_REDIRECT_URL` | Optional | *Enter manually* | `https://<service>.onrender.com/api/calendar/auth/callback` |

## Persistent Disk Configuration

Because the backend currently persists tasks, steps, focus sessions, interventions, and encrypted Gmail/Calendar OAuth tokens in SQLite:
- Attach a **Render Persistent Disk** (`sizeGB: 1`, Name: `unstuck-data`).
- **Mount Path:** `/data`
- **Env Var:** `SQLITE_DB_PATH=/data/companion.sqlite`
- `openDatabase()` automatically creates parent directories (`fs.mkdirSync(..., { recursive: true })`) and runs migrations `001`–`011` idempotently on boot.

*(Note: Render Persistent Disks require a paid Starter plan or above; free web services have ephemeral filesystems and will wipe SQLite on restart.)*

## Render Dashboard Setup Steps (Manual)

1. Push your local commits to GitHub manually from your terminal.
2. In the **Render Dashboard**, click **New → Web Service** (or **New → Blueprint** to load `render.yaml`).
3. Connect your GitHub repository (`main` branch).
4. Verify service settings:
   - **Root Directory:** `apps/backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
5. Attach Persistent Disk: **Mount Path** `/data`, **Size** `1 GB`.
6. Enter all `sync: false` secret environment variables listed above.
7. Trigger **Deploy** and wait for health check to pass.
8. If using Gmail / Google Calendar OAuth, add the Render HTTPS redirect URIs in **Google Cloud Console → Credentials**.

## Post-Deployment Verification

```powershell
# Replace with your actual Render HTTPS domain
Invoke-RestMethod -Uri "https://<your-service>.onrender.com/health"
```

Expected response:
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "procrastination-companion-backend"
  }
}
```

## Building Flutter Against Each Environment

```powershell
# Local backend via USB reverse forwarding (physical phone)
adb reverse tcp:3000 tcp:3000
flutter build apk --debug --target-platform android-arm64 --dart-define=API_BASE_URL=http://127.0.0.1:3000

# Android emulator
flutter build apk --debug --dart-define=API_BASE_URL=http://10.0.2.2:3000

# Hosted Render HTTPS backend (production / private testing)
flutter build apk --release --target-platform android-arm64 --dart-define=API_BASE_URL=https://<your-service>.onrender.com
```
