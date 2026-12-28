# Security, Privacy & Local-First Route Audit

## 1. Backend Route Responsibility Classification

| Route Group | Classification | Reads/Writes SQLite? | Future Local-First Target |
| --- | --- | --- | --- |
| `GET /health` | Infrastructure | No | Stays on backend |
| `GET /api/diagnostics/sarvam` | Infrastructure | No | Stays on backend (admin/dev) |
| `POST /api/speech/transcribe` | **Stateless AI orchestration** | No | Stays on backend |
| `POST /api/speech/synthesize` | **Stateless AI orchestration** | No | Stays on backend |
| `POST /api/tasks/understand` | **Stateless AI orchestration** | No | Stays on backend |
| `POST /api/tasks/understand/voice` | **Stateless AI orchestration** | No | Stays on backend |
| `POST /api/tasks/confirm` | Local-data CRUD | Yes (`tasks`) | Move persistence to Flutter local DB |
| `GET/POST/PATCH /api/tasks` | Local-data CRUD | Yes (`tasks`) | Move persistence to Flutter local DB |
| `/api/tasks/:id/steps*` | Local-data CRUD | Yes (`task_steps`) | Move persistence to Flutter local DB |
| `POST /api/tasks/:id/next-step` | Hybrid AI + CRUD | Yes (`task_steps`, `sessions`) | Become stateless: Flutter sends step/progress context |
| `/api/sessions/*` | Local-data CRUD | Yes (`sessions`, `session_progress`) | Move persistence to Flutter local DB |
| `/api/sessions/:id/stuck*` | Hybrid AI + CRUD | Yes (`stuck_interventions`) | Become stateless: Flutter sends blocker + history summary |
| `/api/calendar/*` | User-specific integration | Yes (`calendar_connections`) | Needs per-user auth before multi-user hosting |
| `/api/gmail/*` | User-specific integration | Yes (`gmail_connections`, `gmail_drafts`) | Needs per-user auth before multi-user hosting |

## 2. Currently Stored User Data in SQLite
- **Productivity data (target: move to device):** `tasks`, `task_steps`, `sessions`, `session_progress`, `stuck_interventions`, `recommendation_history`.
- **Encrypted OAuth data (must stay server-side or secure enclave):** `gmail_connections`, `gmail_drafts`, `gmail_send_attempts`, `gmail_audit_log`, `calendar_connections`.

## 3. OAuth Security & Temporary Storage Findings
- Tokens are encrypted at rest with **AES-256-GCM** using `TOKEN_ENCRYPTION_KEY`.
- OAuth CSRF state is single-use and validated before token exchange.
- Gmail and Calendar scopes and connection tables are strictly isolated.
- **Temporary ephemeral storage warning:** On Render without a persistent disk, SQLite lives at `/tmp/unstuck/companion.sqlite`. All tasks, steps, sessions, interventions, and stored OAuth connections can disappear on any restart, redeploy, or sleep/wake cycle. Do **not** use real personal data in this deployment.
- **Public URL is NOT authentication (`U-006`):** An unguessable `*.onrender.com` URL does not protect routes from discovery or abuse. Keep this deployment strictly for temporary hackathon testing; before any public multi-user launch, implement local-first device storage, per-user authentication, and tenant-scoped token storage.

## 4. Public AI Endpoint Abuse Protection
- Added lightweight fixed-window IP rate limiter (`apps/backend/src/middleware/rateLimit.ts`) on `/api/speech`, `/api/agent`, `/api/tasks/understand`, `/api/tasks/:id/next-step`, and `/api/sessions/:id/stuck`.
- Returns HTTP `429` with `Retry-After` and standard error envelope.
- **Do not** embed a permanent shared secret inside the Flutter APK and treat it as strong auth; before a broad public launch, add per-install ephemeral tokens / Play Integrity or full user sign-in.

## 5. Audio & Logging Hygiene
- Raw audio is **never** persisted to disk on the backend or permanently stored on mobile.
- Mobile deletes temporary `.wav` files immediately inside `finally {}` after upload.
- Backend logs structured latency/status metadata without logging API keys, tokens, or raw audio payloads.
