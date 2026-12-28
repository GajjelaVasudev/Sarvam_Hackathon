# Deployment Guide (Render — Temporary Ephemeral Storage)

> **WARNING — Temporary Hackathon Testing Only:**
> This deployment runs **without a persistent disk** to avoid paid storage during the hackathon.
> SQLite defaults to `/tmp/unstuck/companion.sqlite` when `NODE_ENV=production` and `SQLITE_DB_PATH` is unset.
>
> **All server-side data is temporary and CAN disappear on any restart, redeploy, sleep/wake cycle, or instance replacement:**
> - Tasks and task descriptions
> - Ordered task steps and progression
> - Focus sessions and progress history
> - Stuck interventions and learning-loop outcomes
> - Server-stored Gmail & Google Calendar OAuth tokens and drafts
>
> **Do NOT enter real personal data or treat this deployment as production-ready.**
> **An unguessable `*.onrender.com` URL does not make the service private or authenticated (`U-006`).**

## Free-Tier Limitations (`plan: free`)

- **Idle sleep & cold starts:** Render free web services spin down after periods of inactivity. The first request after sleeping can take **30–60 seconds** to wake up.
- **Temporary storage only:** No persistent disk is attached (`render.yaml` specifies no `disk:` block or paid add-ons). `/tmp/unstuck/companion.sqlite` can be wiped on any restart, redeploy, sleep/wake cycle, or instance replacement.
- **Shared compute limits:** Free instances have limited CPU/RAM and are suitable only for private hackathon testing and demos, not sustained multi-user production traffic.
- **CORS is not security:** Native Flutter Android apps do **not** enforce browser CORS. `CORS_ORIGIN` only governs browser cross-origin requests and does **not** authenticate callers or block direct HTTP clients.
- **No paid Blueprint resources:** `render.yaml` explicitly declares `plan: free` with no databases, persistent disks, cron jobs, or background workers.

## Environment Variables

Configure these in the Render service **Environment** tab (**never commit real values**):

| Variable | Required | Default / Blueprint Value | Purpose |
| --- | --- | --- | --- |
| `NODE_VERSION` | **Yes** | `22.14.0` | Required for Node's built-in `node:sqlite` |
| `NODE_ENV` | Yes | `production` | Activates `/tmp/unstuck/companion.sqlite` default path |
| `PORT` | Auto (Render) | Injected by Render | HTTP port (`3000` fallback locally) |
| `HOST` | No | `0.0.0.0` | Explicit bind address for Render containers |
| `SQLITE_DB_PATH` | No | `/tmp/unstuck/companion.sqlite` (prod) / `./data/companion.sqlite` (dev) | Override only if you later attach a persistent disk (e.g., `/data/companion.sqlite`) |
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

## Render Dashboard Setup Steps (Manual)

1. Push your local commits to GitHub manually from your terminal.
2. In the **Render Dashboard**, click **New → Blueprint** (loads `render.yaml`) or **New → Web Service**.
3. Connect your GitHub repository (`main` branch).
4. Confirm settings:
   - **Root Directory:** `apps/backend`
   - **Runtime:** `Node` (`NODE_VERSION=22.14.0`)
   - **Build Command:** `npm ci --include=dev && npm run build`
     *(Required because `NODE_ENV=production` causes npm to omit `devDependencies` by default, which strips `typescript`, `@types/express`, and `@types/node` needed during `tsc` compilation.)*
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
   - **Persistent Disk:** None (temporary free-tier ephemeral `/tmp` storage)
5. Enter all `sync: false` secret environment variables listed above.
6. Trigger **Deploy** and wait for `/health` to return HTTP `200`.

## Post-Deployment Verification

```powershell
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

# Hosted Render HTTPS backend (temporary hackathon testing)
flutter build apk --release --target-platform android-arm64 --dart-define=API_BASE_URL=https://<your-service>.onrender.com
```
