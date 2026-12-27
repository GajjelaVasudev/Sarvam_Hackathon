# API Reference

Base URL: `http://127.0.0.1:3000` (local dev / ADB USB reverse forwarding).

All responses use the envelope `{ "success": true, "data": ... }` or `{ "success": false, "error": { "code": "...", "message": "..." } }`.

## Health & Diagnostics
- `GET /health` — Backend liveness and uptime.
- `GET /api/diagnostics/sarvam` — Sanitized Sarvam connectivity check (never leaks keys).

## Tasks & Task Steps (`/api/tasks`)
- `GET /api/tasks` — List all tasks.
- `POST /api/tasks` — Create a task (`title`, optional `description`, `estimatedMinutes`, `priority`, `dueAt`, `blocker`, `nextAction`).
- `PATCH /api/tasks/:id` — Update task fields / status (validates lifecycle transitions; `DONE` is terminal).
- `POST /api/tasks/understand` — Sarvam 105B natural-language text task understanding.
- `POST /api/tasks/understand/voice` — Saaras v4 STT → Sarvam 105B task understanding.
- `POST /api/tasks/confirm` — Idempotent persistence of a reviewed task draft (`idempotencyKey`).
- `GET /api/tasks/:id/restart-context` — Aggregated restart context across all sessions for the task.
- `GET /api/tasks/:id/steps` — List ordered task steps + `nextUnfinishedStep`.
- `POST /api/tasks/:id/steps` — Add a task step.
- `PATCH /api/tasks/:id/steps/:stepId` — Update step title, status (`TODO|IN_PROGRESS|DONE|PARKED`), or `isCompleted`.
- `DELETE /api/tasks/:id/steps/:stepId` — Remove a task step.
- `POST /api/tasks/:id/next-step` — Generate or reuse the next distinct working target (`sessionId`, `workSummary`, `clarificationAnswer`, `forceGenerate`, `idempotencyKey`).

## Focus Sessions & Stuck Interventions (`/api/sessions`)
- `GET /api/sessions/active` — Retrieve the currently active focus session (or `null`).
- `GET /api/sessions/history` — Recent focus session history.
- `POST /api/sessions/start` — Start a session (`taskId`, optional `stepId`, `firstAction`, `plannedMinutes`). Auto-creates Step 1 if task has no steps.
- `PATCH /api/sessions/:id/pause` — Pause active session and accumulate `activeSeconds`.
- `PATCH /api/sessions/:id/resume` — Resume paused/interrupted session.
- `POST /api/sessions/:id/progress` — Record progress (`completed`, optional `remaining`, `nextAction`, `idempotencyKey`).
- `POST /api/sessions/:id/interrupt` — Interrupt session and keep task `PARKED`.
- `POST /api/sessions/:id/complete` — Complete session (`markTaskDone` defaults to **`false`**; optional `summary`, `remaining`, `nextAction`, `completedStepId`).
- `GET /api/sessions/:id/restart-context` — Restart context anchored on a session.
- `GET /api/sessions/:id/stuck` — List stuck interventions for a session.
- `POST /api/sessions/:id/stuck` — Diagnose blocker & select outcome-weighted intervention (`blocker`, `explanation`, `avoidStrategy`, `useAi`).
- `PATCH /api/sessions/:id/stuck/:interventionId/outcome` — Record `correctedBlocker`, `tried`, `helped`, `outcomeNotes`.

## Speech (`/api/speech`)
- `POST /api/speech/transcribe` — Saaras v4 audio transcription (base64 JSON).
- `POST /api/speech/understand` — Saaras v4 STT → Agent understanding session.
- `POST /api/speech/synthesize` — Bulbul v3 text-to-speech synthesis (returns base64 audio + `mimeType`).

## Google Calendar (`/api/calendar`)
- `GET /api/calendar/status` — OAuth connection status (no tokens exposed).
- `GET /api/calendar/auth/url` — Generate single-use CSRF-protected Google Calendar OAuth URL.
- `GET /api/calendar/auth/callback` — OAuth callback handler.
- `POST /api/calendar/disconnect` — Revoke and remove stored encrypted tokens.
- `GET /api/calendar/events/today` — Today's events (timezone-aware, default `Asia/Kolkata`).
- `GET /api/calendar/events/upcoming` — Upcoming events (`days`, `timezone`, `limit`).
- `GET /api/calendar/events` — Custom range (`from`, `to`).
- `GET /api/calendar/free-slots` — Deterministic free-slot availability engine.
- `POST /api/calendar/recommendations` — Rank unfinished tasks against available slots.

## Gmail (`/api/gmail`)
- `GET /api/gmail/status` — OAuth connection status.
- `GET /api/gmail/auth/url` — Generate Gmail OAuth URL.
- `GET /api/gmail/auth/callback` — OAuth callback handler.
- `POST /api/gmail/disconnect` — Revoke and remove stored encrypted tokens.
- Search, extract obligations, draft creation/edit, explicit-approval send (`approved: true`), and `SEND_UNKNOWN` reconciliation routes are registered in `apps/backend/src/routes/gmail.routes.ts`.
