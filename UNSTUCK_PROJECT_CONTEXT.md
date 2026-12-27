# Unstuck — Project Context & Handover Document

> **As-of date:** 2026-12-26
> **Repository:** `https://github.com/GajjelaVasudev/Sarvam_Hackathon`
> **Latest commit:** `150cc4d` on `main` (synchronized with `origin/main`, clean working tree)
> **Scope note:** This document describes the project **as it actually exists in the repository today**, distinguishing verified live integrations, mocked/automated-tested code, partial implementations, and unstarted work.

---

## 1. Product Overview

**Unstuck** (referred to by the placeholder name *Procrastination Execution Companion* in older docs like `README.md` and `DECISIONS.md`) is an AI-powered Procrastination Execution Companion built for students during the Sarvam AI Year-End Hackathon.

- **Problem:** Students often know *what* they need to do but stall before starting due to overwhelm, uncertainty, perfectionism, low energy, boredom, or distraction. Generic to-do lists capture tasks without diagnosing resistance, fitting work into real free time, helping execute concrete steps, or preserving restart points.
- **Target users:** Students managing everyday academic and personal tasks (assignments, exam prep, reports, professor emails).
- **Intended core journey:**
  1. Capture intention (typed or spoken via **Saaras v4**).
  2. Understand the task and procrastination blocker (**Sarvam 105B** + Zod validation).
  3. Match a deterministic blocker-specific intervention & tiny first action (optionally spoken via **Bulbul v3**).
  4. Connect to real inbox context (**Gmail**) and real availability (**Google Calendar** free slots + deterministic task recommendations).
  5. Execute in a tracked focus session (`ACTIVE` / `PAUSED` / `INTERRUPTED` / `COMPLETED`).
  6. Preserve progress and restart context across interruptions and server restarts.

---

## 2. Features & Implementation Reality

| Feature | Status | Details & Key Files |
| --- | --- | --- |
| **Backend foundation & health** | **Fully implemented & tested** | Express + TypeScript (ESM), Helmet, CORS, Zod validation, secret-redacting logger, centralized error handler (`apps/backend/src/app.ts`, `src/server.ts`, `src/config/env.ts`, `src/utils/logger.ts`, `src/routes/health.routes.ts`). |
| **Sarvam 105B (Intelligence)** | **Live-verified & tested** | `POST https://api.sarvam.ai/v2/chat/completions`, `reasoning_effort: "none"`, strict JSON schema + Zod output validation, timeout/retry/error classification (`src/modules/sarvam/`). |
| **Saaras v4 (Speech-to-Text)** | **Live-verified & tested** | `POST https://api.sarvam.ai/speech-to-text`, `multipart/form-data`, auto language detection, MIME/size/duration validation (`src/modules/saaras/`). Live round-trip verified. |
| **Bulbul v3 (Text-to-Speech)** | **Live-verified & tested** | `POST https://api.sarvam.ai/text-to-speech`, on-demand base64 audio synthesis (`mp3`/`wav`, 11 Indian/English locales) (`src/modules/bulbul/`). Live round-trip verified. |
| **Agent intelligence & coaching state machine** | **Implemented & mocked-tested** | 7 blocker categories (`OVERWHELM`, `UNCERTAINTY`, `FEAR_PERFECTIONISM`, `BOREDOM`, `LOW_ENERGY`, `DISTRACTION`, `OTHER`), deterministic interventions, first-action quality guardrails, max-1 clarification policy, blocker correction history (`src/modules/agent/`). |
| **SQLite persistence & migrations** | **Implemented & verified across restart** | Node 22 built-in `node:sqlite`, WAL mode, 8 idempotent migrations (`001`–`008`) in `src/db/database.ts`. Active DB: `apps/backend/data/companion.sqlite`. Cross-process restart verified. |
| **Gmail OAuth & read/draft/send** | **Implemented & mocked-tested; OAuth connected locally** | Minimum scopes (`openid`, `email`, `gmail.readonly`, `gmail.compose`), single-use CSRF `state`, AES-256-GCM token encryption (`src/utils/crypto.ts`), search, untrusted-email extraction via Sarvam 105B, draft create/edit, atomic send claim, scoped idempotency, content-bound approval hash, `SEND_UNKNOWN` recovery + reconciliation (`src/modules/gmail/`). Live DB has `google_connections: 1` (`connected`) and `gmail_drafts: 1` (`gmail_send_attempts: 0`). |
| **Google Calendar OAuth** | **Implemented & mocked-tested; OAuth connected locally** | Isolated `calendar_oauth_states` and `calendar_connections`, minimum scope `calendar.events` (`openid`, `email`), encrypted tokens, refresh/revoke (`src/modules/calendar/calendar.oauth.ts`, `calendar.store.ts`). Live DB has `calendar_connections: 1` (`connected`). |
| **Calendar event retrieval (read-only)** | **Implemented & tested (live read confirmed per session history)** | Paginated `GET /calendars/primary/events`, DST-safe `Intl.DateTimeFormat` day boundaries (default `Asia/Kolkata`), event normalization (`src/modules/calendar/calendar.client.ts`, `calendar.time.ts`, `calendar.service.ts`). |
| **Free-time intelligence engine** | **Implemented & tested** | Deterministic interval math: buffers, interval merging, working hours (incl. overnight), all-day/multi-day/cancelled/past-time handling, truncation withholding (`src/modules/calendar/calendar.availability.ts`). |
| **Task store, lifecycle & blocker persistence** | **Implemented & tested** | `tasks` table (`005`–`007`), `TODO`/`IN_PROGRESS`/`PARKED`/`DONE` state machine (`DONE` terminal), nullable `blocker` persisted (`src/modules/recommendations/task.store.ts`, `task.state-machine.ts`). |
| **Deterministic task recommendation engine** | **Implemented & tested** | Additive explainable scoring (urgency, priority, time fit, unfinished momentum, blocker compatibility, repeat avoidance) + `recommendation_history` (`src/modules/recommendations/`). |
| **Sarvam task understanding (text & voice)** | **Implemented & mocked-tested** | Shared `sarvam-105b` extraction pipeline fed by text or `saaras:v4` transcript; review-before-save drafts; idempotent confirmation (`src/modules/tasks/task-understanding.service.ts`). |
| **Focus session engine** | **Implemented & tested** | Extends `sessions`/`session_progress` (`008`), single-active DB constraint, server-side active duration excluding paused/interrupted time, atomic start/pause/resume/interrupt/complete (`src/modules/sessions/focus-session.service.ts`). |
| **Restart context intelligence** | **Implemented & tested** | Deterministic cross-session progress aggregation, accumulated focus time, blocker-aware resume guidance (`src/modules/sessions/restart-context.service.ts`). |
| **Google Calendar focus-block writes** | **Not started** | No `POST` event creation/update/delete exists in `calendar.client.ts`. |
| **Flutter mobile app (`apps/mobile/`)** | **Not started** | Contains only `.gitkeep`. |
| **Design system & Stitch assets (`design/stitch/`)** | **Not started (in repo)** | `assets/`, `references/`, and `screens/` contain only `.gitkeep`. |
| **Multi-user authentication (`U-006`)** | **Not started** | Backend is single-user MVP (`account_id = 'default'`). |
| **Deployment / hosting (`U-007`)** | **Not started** | Local-only runtime right now. |

---

## 3. Architecture

### Repository layout

```text
Sarvam_Hackathon/
├── apps/
│   ├── backend/                     # Node.js + Express + TypeScript backend (active)
│   │   ├── data/companion.sqlite    # Local SQLite DB (gitignored; migrations 1–8 applied)
│   │   ├── scripts/smoke-sarvam.ts  # Opt-in live Sarvam 105B smoke test
│   │   ├── src/
│   │   │   ├── app.ts               # Express app factory (middleware + router mounting)
│   │   │   ├── server.ts            # Process bootstrap, DB/service wiring, graceful shutdown
│   │   │   ├── config/env.ts        # Zod-validated environment configuration
│   │   │   ├── db/
│   │   │   │   ├── database.ts      # node:sqlite opener + migrations 001–008
│   │   │   │   └── sqlite-session.store.ts
│   │   │   ├── middleware/          # validate.ts, errorHandler.ts
│   │   │   ├── utils/               # crypto.ts (AES-256-GCM), logger.ts (secret redaction)
│   │   │   ├── modules/
│   │   │   │   ├── sarvam/          # Sarvam 105B client, service, errors, types
│   │   │   │   ├── saaras/          # Saaras v4 STT client, service, types
│   │   │   │   ├── bulbul/          # Bulbul v3 TTS client, service, types
│   │   │   │   ├── agent/           # Schemas, AgentService, intervention policy, state machine, store
│   │   │   │   ├── gmail/           # OAuth, API v1 client, store, state machine, hardened service
│   │   │   │   ├── calendar/        # OAuth, API v3 client, time/DST helper, availability, service
│   │   │   │   ├── recommendations/ # TaskStore, task state machine, engine, history store, service
│   │   │   │   ├── tasks/           # TaskUnderstandingService (text + voice -> draft -> confirm)
│   │   │   │   └── sessions/        # FocusSessionService, state machine, RestartContextService
│   │   │   └── routes/              # 10 Express route modules
│   │   ├── tests/                   # 15 test files, 111 passing tests (node:test + tsx)
│   │   ├── .env                     # Present locally (gitignored; all 6 key vars SET)
│   │   ├── .env.example
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── mobile/                      # Empty (.gitkeep only)
├── design/stitch/{assets,references,screens}/  # Empty (.gitkeep only)
├── docs/                            # PRODUCT_VISION, AGENT_SPEC, ARCHITECTURE, INTEGRATIONS, SARVAM_AI_USAGE
├── scripts/                         # Empty (.gitkeep only)
├── .env.example                     # Root placeholder (older subset of keys)
├── .gitignore
├── DECISIONS.md
├── IMPLEMENTATION_STATUS.md
├── LICENSE
└── README.md
```

### Runtime dependencies (`apps/backend/package.json`)

Only 5 runtime packages: `express`, `zod`, `dotenv`, `helmet`, `cors`. Zero SDK bloat — all external APIs use native Node 22 `fetch`, `FormData`, `Blob`, `node:crypto`, and `node:sqlite`.

### Key architectural decisions (`DECISIONS.md` + implemented code)

- **LLM interprets; deterministic code decides:** Sarvam 105B extracts structured JSON; TypeScript owns blocker validation, intervention selection, first-action quality guardrails, time math, task ranking, lifecycle transitions, approval gates, and restart context.
- **SQLite MVP via `node:sqlite`:** Zero native compilation on Windows, WAL mode, `foreign_keys = ON`, `busy_timeout = 5000`, transactional migrations (`001`–`008`).
- **Separate protocol clients:** `sarvam`, `saaras`, and `bulbul` keep independent REST/multipart/JSON contracts while sharing `SarvamError`, HTTP error classification, and safe logging.
- **Strict Gmail & Calendar isolation:** Separate OAuth state tables, connection tables, redirect URIs, error classes, and disconnect/revocation paths.
- **Token encryption at rest:** AES-256-GCM (`v1:<iv>:<tag>:<ciphertext>`) via `src/utils/crypto.ts`.
- **Credit conservation:** Automated tests mock all AI/Google HTTP calls (**0 credits consumed**). Bulbul TTS is strictly on-demand.

---

## 4. External Integrations

| Service | Protocol / Model | Status | Notes |
| --- | --- | --- | --- |
| **Sarvam 105B** | `POST https://api.sarvam.ai/v2/chat/completions` (`sarvam-105b`) | **Connected & live-verified** | `api-subscription-key` header; `reasoning_effort: "none"` prevents reasoning tokens exhausting `max_tokens` (`content: null`). |
| **Saaras v4 (STT)** | `POST https://api.sarvam.ai/speech-to-text` (`saaras:v4`) | **Connected & live-verified** | `multipart/form-data`, max 30s REST audio, 5 MB default cap, 23 languages. |
| **Bulbul v3 (TTS)** | `POST https://api.sarvam.ai/text-to-speech` (`bulbul:v3`) | **Connected & live-verified** | Max 2,500 chars, 11 languages, returns base64 audio (`mp3`/`wav`). |
| **Gmail API v1** | `https://gmail.googleapis.com/gmail/v1/users/me/...` | **OAuth connected in local DB; send flow mocked-tested** | Scopes: `openid`, `email`, `gmail.readonly`, `gmail.compose`. Live DB has 1 connected account and 1 draft record, 0 send attempts. |
| **Google Calendar API v3** | `https://www.googleapis.com/calendar/v3/calendars/primary/events` | **OAuth connected in local DB; read-only** | Scopes: `openid`, `email`, `calendar.events`. No write operations implemented yet. |

No other external services, analytics tools, or LLM providers are integrated.

---

## 5. Backend Reference

### All Registered API Endpoints

| Area | Method & Path | Route File | Notes |
| --- | --- | --- | --- |
| **Health** | `GET /health` | `health.routes.ts` | Backend status, uptime, timestamp |
| **Diagnostics** | `GET /api/diagnostics/sarvam` | `diagnostics.routes.ts` | Minimal-token live Sarvam check (sanitized) |
| **Agent** | `POST /api/agent/understand` | `agent.routes.ts` | Typed intention → validated task/blocker JSON |
| **Speech** | `POST /api/speech/transcribe` | `speech.routes.ts` | Saaras STT (JSON base64 audio, 8 MB limit) |
| | `POST /api/speech/understand` | `speech.routes.ts` | Saaras STT → `AgentService.createSession` |
| | `POST /api/speech/synthesize` | `speech.routes.ts` | Bulbul TTS on demand |
| **Coaching Sessions** | `POST /api/sessions` | `sessions.routes.ts` | Create coaching session (`CAPTURED`→…) |
| | `GET /api/sessions` | `sessions.routes.ts` | List sessions |
| | `GET /api/sessions/:id` | `sessions.routes.ts` | Get session |
| | `POST /api/sessions/:id/clarify` | `sessions.routes.ts` | Answer clarification (max 1) |
| | `POST /api/sessions/:id/correct-blocker` | `sessions.routes.ts` | Override blocker & re-select intervention |
| | `POST /api/sessions/:id/start` | `sessions.routes.ts` | Coaching transition → `WORKING` |
| | `POST /api/sessions/:id/park` | `sessions.routes.ts` | Park coaching session |
| | `POST /api/sessions/:id/resume` | `sessions.routes.ts` | Resume parked coaching session |
| | `POST /api/sessions/:id/speak` | `sessions.routes.ts` | On-demand Bulbul TTS for session |
| **Focus Sessions** | `GET /api/sessions/active` | `focus-sessions.routes.ts` | Current `ACTIVE` focus session or `null` |
| | `GET /api/sessions/history` | `focus-sessions.routes.ts` | Recent focus sessions |
| | `POST /api/sessions/start` | `focus-sessions.routes.ts` | Atomic start from `taskId` |
| | `PATCH /api/sessions/:id/pause` | `focus-sessions.routes.ts` | Pause & accumulate active seconds |
| | `PATCH /api/sessions/:id/resume` | `focus-sessions.routes.ts` | Resume paused/interrupted focus session |
| | `POST /api/sessions/:id/progress` | `focus-sessions.routes.ts` | **Shadows** `sessions.routes.ts` handler (see Known Issues) |
| | `POST /api/sessions/:id/interrupt` | `focus-sessions.routes.ts` | Interrupt, save restart point, park task |
| | `POST /api/sessions/:id/complete` | `focus-sessions.routes.ts` | **Shadows** `sessions.routes.ts` handler (see Known Issues) |
| | `GET /api/sessions/:id/restart-context` | `focus-sessions.routes.ts` | Persisted restart context |
| **Tasks** | `GET /api/tasks` | `recommendations.routes.ts` | List all tasks |
| | `POST /api/tasks` | `recommendations.routes.ts` | Create task directly |
| | `PATCH /api/tasks/:id` | `recommendations.routes.ts` | Update task (lifecycle & blocker enforced) |
| | `GET /api/tasks/:id/restart-context` | `recommendations.routes.ts` | Task-level restart context |
| | `POST /api/tasks/understand` | `task-understanding.routes.ts` | Natural-language text → task draft (`persisted: false`) |
| | `POST /api/tasks/understand/voice` | `task-understanding.routes.ts` | Voice audio (base64, 8 MB limit) → transcript → draft |
| | `POST /api/tasks/confirm` | `task-understanding.routes.ts` | Save reviewed/edited draft (idempotent) |
| **Recommendations** | `POST /api/calendar/recommendations` | `recommendations.routes.ts` | Deterministic task ranking against free slots |
| | `GET /api/calendar/recommendations/history` | `recommendations.routes.ts` | Recent recommendation history |
| | `PATCH /api/calendar/recommendations/:id/outcome` | `recommendations.routes.ts` | Mark `STARTED` / `DISMISSED` / `IGNORED` |
| **Calendar** | `GET /api/calendar/status` | `calendar.routes.ts` | Connection status (no tokens) |
| | `GET /api/calendar/auth/url` | `calendar.routes.ts` | OAuth URL + CSPRNG `state` |
| | `GET /api/calendar/auth/callback` | `calendar.routes.ts` | Exchange code, store encrypted tokens |
| | `POST /api/calendar/disconnect` | `calendar.routes.ts` | Best-effort revoke + local delete |
| | `GET /api/calendar/events/today` | `calendar.routes.ts` | DST-safe local day events |
| | `GET /api/calendar/events/upcoming` | `calendar.routes.ts` | Upcoming 1–30 days |
| | `GET /api/calendar/events` | `calendar.routes.ts` | Custom ISO range (max 31 days) |
| | `GET /api/calendar/free-slots` | `calendar.routes.ts` | Deterministic available focus windows |
| **Gmail** | `GET /api/gmail/status` | `gmail.routes.ts` | Connection status (no tokens) |
| | `GET /api/gmail/auth/url` | `gmail.routes.ts` | OAuth URL + CSPRNG `state` |
| | `GET /api/gmail/auth/callback` | `gmail.routes.ts` | Exchange code, store encrypted tokens |
| | `POST /api/gmail/disconnect` | `gmail.routes.ts` | Best-effort revoke + local delete |
| | `POST /api/gmail/emails/search` | `gmail.routes.ts` | Bounded Gmail query (`maxResults: 1..10`) |
| | `GET /api/gmail/emails/:id` | `gmail.routes.ts` | Full email detail |
| | `POST /api/gmail/emails/:id/understand` | `gmail.routes.ts` | Untrusted email extraction via Sarvam 105B |
| | `POST /api/gmail/drafts` | `gmail.routes.ts` | Create Gmail draft |
| | `PATCH /api/gmail/drafts/:id` | `gmail.routes.ts` | Edit draft (invalidates approval) |
| | `POST /api/gmail/drafts/:id/approve` | `gmail.routes.ts` | Bind approval hash to current content |
| | `POST /api/gmail/drafts/:id/send` | `gmail.routes.ts` | Atomic claim, explicit approval, send, verify |
| | `POST /api/gmail/drafts/:id/reconcile` | `gmail.routes.ts` | Reconcile `SEND_UNKNOWN` without resending |

*(Note: `GET /api/gmail/drafts/:id` is **not** registered.)*

### SQLite Database Schema (`apps/backend/data/companion.sqlite`)

| Table | Migration | Live Row Count | Purpose |
| --- | --- | --- | --- |
| `schema_migrations` | core | 8 | Applied migration versions `1`–`8` |
| `sessions` | `001`, `008` | 0 | Shared table for coaching sessions (`focus_status IS NULL`) and focus sessions (`focus_status IN ('ACTIVE','PAUSED','COMPLETED','INTERRUPTED')`) with unique partial index enforcing at most 1 `ACTIVE` focus session |
| `session_blocker_corrections` | `001` | 0 | History of user blocker overrides |
| `session_progress` | `001`, `008` | 0 | Completed work, remaining work, next action, notes, optional `idempotency_key` |
| `oauth_states` | `002` | 1 | Gmail single-use CSRF state tokens (10-min TTL) |
| `google_connections` | `002` | 1 | Encrypted Gmail OAuth credentials (`status: connected`) |
| `gmail_drafts` | `002`, `003` | 1 | Draft refs, content/approval hashes, send attempts, scoped unique `(account_id, send_idempotency_key)` |
| `gmail_send_attempts` | `003` | 0 | Attempt history (`STARTED`, `SUCCEEDED`, `FAILED`, `UNKNOWN`) |
| `action_audit_log` | `002` | 7 | Audit trail for Gmail & Calendar OAuth/action events |
| `calendar_oauth_states` | `004` | 0 | Calendar single-use CSRF state tokens |
| `calendar_connections` | `004` | 1 | Encrypted Calendar OAuth credentials (`status: connected`) |
| `tasks` | `005`, `006`, `007` | 0 | Task records, lifecycle status, nullable `blocker`, `confirm_idempotency_key` |
| `recommendation_history` | `007` | 0 | Recommended `task_id` (`ON DELETE SET NULL`), outcome (`PENDING`/`STARTED`/`DISMISSED`/`IGNORED`), `idempotency_key` |

---

## 6. Frontend / Mobile Status

**Not started.** `apps/mobile/` contains only `.gitkeep`. There is no `pubspec.yaml`, no Dart/Flutter code, no screens, no navigation, no state management, and no API client yet.

---

## 7. Design System Status

**Not present in repository.** `design/stitch/assets/`, `design/stitch/references/`, and `design/stitch/screens/` each contain only `.gitkeep`. There are no finalized colours, typography tokens, glass UI specifications, or Stitch screen exports committed to the repo yet.

---

## 8. Current Progress Summary

- **Completed & verified (live):** Backend foundation, Sarvam 105B, Saaras v4, Bulbul v3, SQLite cross-process persistence, migrations `001`–`008`, Gmail OAuth connection, Google Calendar OAuth connection.
- **Completed & automated-tested (mocked external APIs / real SQLite):** Gmail search/extract/draft/approval/atomic-send/reconciliation, Calendar event retrieval & DST handling, free-time availability engine, task store/lifecycle/blocker persistence, deterministic task recommendations & history, Sarvam text/voice task understanding, focus session engine, restart context intelligence (**111/111 tests passing** as of `150cc4d`).
- **Not started:** Flutter mobile app, design system / Stitch assets in repo, Google Calendar focus-block event writes, `GET /api/gmail/drafts/:id`, user authentication (`U-006`), production deployment (`U-007`).

---

## 9. Known Issues, Debt & Architectural Concerns

1. **Shadowed routes on `/api/sessions`:** In `src/app.ts`, `focus-sessions.routes.ts` mounts before `sessions.routes.ts`. Both register `POST /api/sessions/:id/progress` and `POST /api/sessions/:id/complete` with different request schemas (`{ completed }` vs `{ summary }`) and different row filters (`focus_status IS NOT NULL` vs coaching sessions). Coaching session calls to those two paths will hit the focus session router and fail validation/lookup.
2. **Stale documentation:** `README.md`, `IMPLEMENTATION_STATUS.md`, `DECISIONS.md`, and `docs/ARCHITECTURE.md` have not been updated since Phases 1–4 and still show Calendar, tasks, and focus sessions as pending/unstarted.
3. **No `GET /api/gmail/drafts/:id`:** Callers cannot fetch a single draft record by ID after creation/send/reconciliation.
4. **Single-user MVP singleton:** There is no user auth/JWT (`U-006`). Gmail and Calendar connections both use `id = 'default'`; `sessions` and `tasks` have no `user_id`.
5. **Distributed send guarantee:** Local SQLite and Gmail API cannot share one atomic transaction. `SEND_UNKNOWN` + `reconcileDraft()` prevent blind automatic resends, but the backend cannot claim distributed exactly-once delivery.
6. **Live Gmail send unverified:** `gmail_drafts` has 1 row and `gmail_send_attempts` has 0 rows — a real end-to-end approved send has not yet been recorded in this DB.
7. **`node:sqlite` experimental warning:** Node 22.18 prints `ExperimentalWarning: SQLite is an experimental feature` on startup (harmless for hackathon MVP; plan PostgreSQL or stable driver post-hackathon).
8. **Missing root `.env.example` keys:** Root `.env.example` lacks `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CALENDAR_REDIRECT_URL`, `SAARAS_MODEL`, `BULBUL_MODEL`, and `SQLITE_DB_PATH` (all are present in `apps/backend/.env.example`).
9. **Audio transport:** Voice endpoints currently accept JSON base64 (`8mb` limit) rather than direct binary `multipart/form-data`.

---

## 10. Recommended Next Steps

1. **Resolve route collision on `/api/sessions`** — move focus sessions to `/api/focus-sessions` (or consolidate with coaching sessions) so `POST /:id/progress` and `POST /:id/complete` never shadow each other.
2. **Add `GET /api/gmail/drafts/:id`** (and optionally `GET /api/gmail/drafts`) so Flutter can preview/refresh draft status cleanly.
3. **Implement Google Calendar focus-block writes** (approval-gated `POST /api/calendar/focus-blocks` + `POST /:id/create`, reusing the Gmail atomic claim, content-hash approval, and verification pattern).
4. **Sync stale docs** (`README.md`, `IMPLEMENTATION_STATUS.md`, `DECISIONS.md`, `docs/ARCHITECTURE.md`) to match `UNSTUCK_PROJECT_CONTEXT.md`.
5. **Populate `design/stitch/`** with finalized Unstuck design tokens, colour palette, typography, glass UI references, and exported screens.
6. **Initialize and build the Flutter client (`apps/mobile/`)** against the existing backend APIs for the core hackathon demo loop: Capture (voice/text) → Review & Confirm → Recommend (Calendar-aware) → Focus Session → Interrupt/Restart → Gmail Assist.
7. **Live end-to-end demo verification** — run a real authorized Gmail read/draft/approved-send test and a real Calendar-to-focus-session walkthrough before judging.

---

## 11. Local Development Workflow

```powershell
# 1. Install backend dependencies
cd apps/backend
npm install

# 2. Configure environment (apps/backend/.env — gitignored)
Copy-Item .env.example .env
# Required keys currently configured in apps/backend/.env:
#   SARVAM_API_KEY
#   GOOGLE_OAUTH_CLIENT_ID
#   GOOGLE_OAUTH_CLIENT_SECRET
#   GOOGLE_OAUTH_REDIRECT_URL
#   GOOGLE_CALENDAR_REDIRECT_URL
#   TOKEN_ENCRYPTION_KEY   # 64-char hex (32 bytes) for AES-256-GCM

# Optional config defaults (see src/config/env.ts):
#   PORT=3000, NODE_ENV=development, CORS_ORIGIN=*
#   SARVAM_MODEL=sarvam-105b, SAARAS_MODEL=saaras:v4, BULBUL_MODEL=bulbul:v3
#   SQLITE_DB_PATH=./data/companion.sqlite

# 3. Run locally
npm run dev              # tsx watch src/server.ts

# 4. Quality checks & build
npm run typecheck        # tsc --noEmit -p tsconfig.json
npm run build            # tsc -p tsconfig.json -> dist/
npm start                # node dist/server.js

# 5. Testing
npm test                 # 111 mocked/SQLite tests (0 Sarvam credits, 0 emails sent)
npm run smoke:sarvam     # Opt-in live Sarvam 105B smoke test (consumes minimal credits)
```
