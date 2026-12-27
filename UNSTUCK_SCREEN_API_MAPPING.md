# Unstuck Mobile App — Screen-to-API Mapping

> **As-of date:** 2026-12-27
> **Backend baseline:** `apps/backend/src/app.ts` and `apps/backend/src/routes/*.ts` at commit `150cc4d`
> **API envelope:** Every route returns `{ success: true, data: ... }` or `{ success: false, error: { code, message, details? } }`.
> **Status legend:** `Implemented` (ready to wire) · `Partial` (works with gap/caveat) · `Missing` (backend endpoint absent) · `Client-only` (no backend needed)

---

## 1. Master Screen Matrix (All 13 Canonical Stitch Screens)

| # | Screen | Artboard | Dock? | Primary Backend Integration | Status | Notes / Gaps |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | Unstuck Home Dashboard | `Home.html` | Yes (`Home`) | Recommendations, Free Slots, Events Today, Active Session, Tasks, Restart Context | **Partial** | Missing `Notifications` endpoint and user profile name/avatar endpoint |
| 02 | Voice & Text Capture | `Capture.html` | No (voice dock) | `POST /api/tasks/understand`, `POST /api/tasks/understand/voice`, `POST /api/speech/synthesize` | **Implemented** | Base64 JSON (8 MB cap), not binary multipart; replace legacy `VoicePermission.html` link |
| 03 | Task Understanding & Review | `Review.html` | No | `POST /api/tasks/confirm`, `POST /api/sessions/start`, `PATCH /api/tasks/:id` | **Implemented** | Backend supports **7** blockers; UI shows 4 chips (see §3) |
| 04 | Focus Session | `Focus.html` | Yes (`Focus`) | `GET /api/sessions/active`, `POST /api/sessions/start`, `PATCH /api/sessions/:id/pause`, `PATCH /api/sessions/:id/resume`, `POST /api/sessions/:id/progress`, `POST /api/sessions/:id/interrupt`, `POST /api/sessions/:id/complete` | **Implemented** | **Shadowing warning:** `focus-sessions.routes.ts` shadows coaching session `/progress` & `/complete` |
| 05 | Progress & Restart | `Restart.html` | Yes (none active) | `GET /api/sessions/:id/restart-context`, `GET /api/tasks/:id/restart-context`, `PATCH /api/sessions/:id/resume`, `POST /api/sessions/start` | **Implemented** | `completedWork` is a list of progress entries; UI expects `X / Y parts` — derive cleanly without inventing `Y` |
| 06 | Task Management | `Tasks.html` | Yes (`Tasks`) | `GET /api/tasks`, `PATCH /api/tasks/:id` | **Partial** | Search/filtering is client-side (fine for MVP); no `DELETE /api/tasks/:id` endpoint |
| 07 | Profile & Preferences | `Profile.html` | Yes (`Profile`) | Calendar OAuth (`/status`, `/auth/url`, `/disconnect`), Gmail OAuth (`/status`, `/auth/url`, `/disconnect`), `GET /api/sessions/history`, `GET /api/tasks` | **Partial** | No user profile/auth (`U-006`), no `On time %` metric, no persisted preferences/nudges API |
| 08 | Splash (Light & Dark) | `Splash.html` | No | None | **Client-only** | Persist theme in `SharedPreferences('unstuck_theme')`; auto-route to `09` or `01` |
| 09 | Onboarding Flow (1–3) | `Onboarding.html` | No | None | **Client-only** | Persist `unstuck_onboarding_completed` locally |
| 10 | Contextual Loading States | `LoadingStates.html` | Yes | Driven by real in-flight API calls (Sarvam, Saaras, Calendar, Focus, Sync, Restart) | **Client-only** | Reuse across screens `01`–`07` |
| 11 | Dialogs, Sheets & Toasts | `Overlays.html` | Yes | Action sheets invoke `complete`, `progress`, OAuth `/auth/url`, OS mic permission | **Implemented** | `Complete this session?` → `/complete`; `Record progress` → `/progress` |
| 12 | Empty & Error States | `EmptyStates.html` | Yes | Driven by empty responses & error codes (`CALENDAR_NOT_CONNECTED`, offline, `SAARAS` failure) | **Client-only** | Wire real error codes to matching recovery cards |
| 13 | Component Interaction States | `ComponentStates.html` | Yes | None (UI kit showcase) | **Client-only** | Optional debug-only route |

---

## 2. Detailed Screen-by-Screen Contracts

### `01 · Unstuck Home Dashboard`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| Greeting (`Good morning, Vasudev.`) | None (static / local pref) | — | No user profile table (`U-006`) | **Missing** (use local display name) |
| Notifications bell | None | — | No notifications service/table | **Missing** (hide dot or show placeholder sheet) |
| Hero Recommended Task Card | `POST /api/calendar/recommendations` | `{ timezone?, workingStart?, workingEnd?, minMinutes?, currentBlocker?, maxAlternatives? }` | `best` (task, slot, reason, suggestedFirstAction), `estimatedMinutes` | **Implemented** |
| Daily Overview — Free Time Ring | `GET /api/calendar/free-slots` | `?date=YYYY-MM-DD&timezone=...&workingStart=09:00&workingEnd=21:00` | `totalAvailableMinutes`, `slotCount`, `freeSlots[]`, `truncated`/`warning` | **Implemented** |
| Daily Overview — Events Today | `GET /api/calendar/events/today` | `?timezone=...` | `events.length` | **Implemented** |
| Daily Overview — In Progress | `GET /api/tasks` | — | Count where `status == 'IN_PROGRESS'` | **Implemented** |
| Resume Card (`Pick up where you left off`) | `GET /api/sessions/active` + `GET /api/sessions/history` + `GET /api/tasks/:id/restart-context` | — | `task.title`, `completedWork.length`, `suggestedNextAction`, `totalActiveSeconds` | **Implemented** (note: `totalParts` does not exist in backend — show completed entries count rather than fake `3 / 5`) |
| Quick Capture Capsule | Navigates to `02 · Capture` | — | — | **Client-only** |

### `02 · Voice & Text Capture`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| Voice capture (`Listen` → `Think`) | `POST /api/tasks/understand/voice` | `{ audioBase64, mimeType, filename?, languageCode?, mode: 'transcribe', durationSeconds?, timezone? }` (8 MB JSON cap, <=30s audio) | `source: 'voice'`, `persisted: false`, `transcription`, `draft` (`title`, `description`, `dueAt`, `estimatedMinutes`, `priority`, `blocker`, `firstAction`, `confidence`, `uncertainties`) | **Implemented** |
| Text fallback (`Find my first step`) | `POST /api/tasks/understand` | `{ text (3..1500 chars), timezone? }` | `source: 'text'`, `persisted: false`, `draft` | **Implemented** |
| Spoken response (`Speak` state) | `POST /api/speech/synthesize` | `{ text (<=2500 chars), languageCode?, speaker?, outputFormat? }` | Base64 `mp3`/`wav` audio (Bulbul v3) | **Implemented** |
| `more_vert` mic permission | OS permission + `11 · Overlays` sheet | — | Replaces legacy `../voice-permission/VoicePermission.html` | **Client-only** |
| Note on `POST /api/speech/understand` | Exists for coaching sessions (`AgentService.createSession`) | `{ audioBase64, mimeType, ... }` | `{ transcription, session }` | **Implemented** (alternate flow if coaching Q&A is desired later) |

### `03 · Task Understanding & Review`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| Save draft (`Save to Tasks`) | `POST /api/tasks/confirm` | `{ title, description?, estimatedMinutes? (5..720), priority ('LOW'\|'MEDIUM'\|'HIGH'\|'CRITICAL'), dueAt?, blocker?, nextAction?, idempotencyKey? }` | `{ task, replayed }` (`201` created, `200` replayed) | **Implemented** |
| `Confirm & Start Focus` | `POST /api/tasks/confirm` → `POST /api/sessions/start` | 1) confirm draft → get `task.id`; 2) `{ taskId, firstAction?, plannedMinutes? (5..480), recommendationHistoryId? }` | `FocusSessionRecord` (`id`, `focusStatus: 'ACTIVE'`, `plannedMinutes`, `activeSeconds`) | **Implemented** |
| Edit existing task (from `05` / `06`) | `PATCH /api/tasks/:id` | `{ title?, description?, estimatedMinutes?, priority?, dueAt?, status?, blocker?, nextAction? }` | Updated `TaskRecord` | **Implemented** |

### `04 · Focus Session`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| Restore active session on open | `GET /api/sessions/active` | — | `FocusSessionRecord \| null` | **Implemented** |
| Start session | `POST /api/sessions/start` | `{ taskId, firstAction?, plannedMinutes?, recommendationHistoryId? }` | `FocusSessionRecord` (`201`) | **Implemented** |
| `Pause` | `PATCH /api/sessions/:id/pause` | — | Updated `FocusSessionRecord` (`focusStatus: 'PAUSED'`, `activeSeconds`) | **Implemented** |
| `Resume` | `PATCH /api/sessions/:id/resume` | — | Updated `FocusSessionRecord` (`focusStatus: 'ACTIVE'`, `lastResumedAt`) | **Implemented** |
| Record progress (sheet) | `POST /api/sessions/:id/progress` | `{ completed, remaining?, nextAction?, notes?, idempotencyKey? }` | Updated session/progress | **Implemented** (shadows coaching route — see Gap Analysis #1) |
| `End session` (interrupt/park) | `POST /api/sessions/:id/interrupt` | `{ reason?, remaining?, nextAction?, notes? }` | `FocusSessionRecord` (`INTERRUPTED`, task parked) | **Implemented** |
| Complete session (dialog) | `POST /api/sessions/:id/complete` | `{ summary?, markTaskDone? (default true), notes? }` | Completed session + task | **Implemented** (shadows coaching route — see Gap Analysis #1) |

### `05 · Progress & Restart`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| Load restart context (from session) | `GET /api/sessions/:id/restart-context` | — | `RestartContext`: `task`, `lastSessionStatus`, `lastBlocker`, `completedWork[]`, `remainingWork`, `suggestedNextAction`, `needsNextActionPrompt`, `totalActiveSeconds`, `lastInterruption`, `intervention`, `restartMessage` | **Implemented** |
| Load restart context (from task) | `GET /api/tasks/:id/restart-context` | — | Same `RestartContext` shape aggregated across all sessions for that task | **Implemented** |
| `Continue working` | `PATCH /api/sessions/:id/resume` (if `PAUSED`/`INTERRUPTED`) or `POST /api/sessions/start` | `taskId`, `firstAction: suggestedNextAction` | `FocusSessionRecord` → route to `04 · Focus` | **Implemented** |
| `Adjust plan or blocker` | Route to `03 · Review` with `task` prefilled | Save via `PATCH /api/tasks/:id` | Updated `TaskRecord` | **Implemented** |

### `06 · Task Management`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| List all tasks | `GET /api/tasks` | — | `TaskRecord[]` | **Implemented** |
| Update status / blocker / fields | `PATCH /api/tasks/:id` | `UpdateTaskRequest` (`DONE` is terminal) | `TaskRecord` | **Implemented** |
| Search & filter tabs | Client-side over `GET /api/tasks` | Filter by `title`, `description`, `status`, `dueAt` | Filtered sections | **Client-only** |
| Delete task | None | — | No `DELETE /api/tasks/:id` route | **Missing** (optional) |

### `07 · Profile & Preferences`

| UI Element | Backend Endpoint | Request / Key Fields | Response Fields Used | Status |
| --- | --- | --- | --- | --- |
| Google Calendar status / connect / disconnect | `GET /api/calendar/status`, `GET /api/calendar/auth/url`, `POST /api/calendar/disconnect` | None | `{ connected, email?, scopes?, ... }` / `{ url }` | **Implemented** (never exposes tokens) |
| Gmail status / connect / disconnect | `GET /api/gmail/status`, `GET /api/gmail/auth/url`, `POST /api/gmail/disconnect` | None | `{ connected, email?, scopes?, ... }` / `{ url }` | **Implemented** (never exposes tokens) |
| Stats — `This week` | `GET /api/sessions/history` | Client-side sum `activeSeconds` for past 7 days | Duration string | **Partial** (client-computed) |
| Stats — `Completed` | `GET /api/tasks` | Count `status == 'DONE'` | Integer count | **Partial** (client-computed) |
| Stats — `On time %` | None | — | No `completedAt` vs `dueAt` tracking on `tasks` | **Missing** (do not fabricate `100%`) |
| `Edit profile` / `Sign out` / `Account settings` | None | — | Single-user MVP (`U-006`) | **Missing** |
| `Language` / `Gentle nudges` / `App preferences` | None (local `SharedPreferences`) | `languageCode` passed to Saaras/Bulbul requests | Persisted locally on device | **Client-only** |

### Optional Companion Flow: Gmail Assist (Backend-Ready, Not Yet a Dedicated Stitch Screen)

| Capability | Backend Endpoint | Notes |
| --- | --- | --- |
| Search relevant emails | `POST /api/gmail/emails/search` | `{ query, maxResults: 1..10 }` |
| Get email details | `GET /api/gmail/emails/:id` | Single email |
| Extract deadline/actions (untrusted input) | `POST /api/gmail/emails/:id/understand` | Sarvam 105B extraction |
| Create / edit draft | `POST /api/gmail/drafts`, `PATCH /api/gmail/drafts/:id` | Edit invalidates approval hash |
| Fetch single draft | `GET /api/gmail/drafts/:id` | **Missing** — add before building draft reload UI |
| Approve & send draft | `POST /api/gmail/drafts/:id/approve` → `POST /api/gmail/drafts/:id/send` | Requires explicit `approved: true`, supports idempotency key |
| Reconcile uncertain send | `POST /api/gmail/drafts/:id/reconcile` | Handles `SEND_UNKNOWN` safely without resending |

---

## 3. Enum Alignment Matrix (UI vs Backend)

| Concept | Stitch UI Values | Backend Values (`task.types.ts` / `agent.schemas.ts`) | Alignment Action |
| --- | --- | --- | --- |
| **Blocker** | `Feeling overwhelmed`, `Unclear start`, `Low energy`, `Perfectionism` (4 chips) | `OVERWHELM`, `UNCERTAINTY`, `LOW_ENERGY`, `FEAR_PERFECTIONISM`, `BOREDOM`, `DISTRACTION`, `OTHER` (7 values) | Map the 4 primary chips directly; add a compact "More" chip/sheet for `BOREDOM`, `DISTRACTION`, `OTHER` so AI-extracted blockers are never silently lost |
| **Priority** | `High`, `Medium`, `Low` | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` | Display `CRITICAL` as `High` + urgent badge (or add `Critical` option) so `CRITICAL` tasks aren't silently downgraded on edit |
| **Focus Duration** | `15m`, `25m`, `45m` | `estimatedMinutes: 5..720`, `plannedMinutes: 5..480` | Preset pills `15m`/`25m`/`45m` map cleanly; support custom display if AI extracts e.g. `60m` |
| **Task Status** | `In Progress`, `Upcoming`, `Completed` | `TODO`, `IN_PROGRESS`, `PARKED`, `DONE` | Group `IN_PROGRESS` + `PARKED` under In Progress (with a `Paused`/`Saved` pill for `PARKED`); `TODO` under Upcoming; `DONE` under Completed |
| **Session Status** | `Focusing`, `Paused` (`04`) | `ACTIVE`, `PAUSED`, `INTERRUPTED`, `COMPLETED` | Map `ACTIVE`→`Focusing`, `PAUSED`/`INTERRUPTED`→`Paused` |
