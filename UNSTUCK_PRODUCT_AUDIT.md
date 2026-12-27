# Unstuck — Complete Product Audit

> **As-of date:** 2026-12-27
> **Workspace:** `G:\Development\Sarvam_Hackathon` (commit `c949ff6` on `main`)
> **Scope:** Full-stack audit of Flutter mobile (`apps/mobile/`), Node/Express/SQLite backend (`apps/backend/`), Sarvam AI (`sarvam-105b`, `saaras:v4`, `bulbul:v3`), Gmail OAuth/API, and Google Calendar OAuth/API.

---

## 1. Verified Bugs (Confirmed Directly in Source Code)

| ID | Priority | Bug | Root Cause & Exact File | User Impact |
| --- | --- | --- | --- | --- |
| **V-01** | **Critical** | Voice capture drops the real transcript & detected language | `apps/backend/src/modules/tasks/task-understanding.service.ts:231` returns top-level `{ source, transcript, languageCode, draft }`. `apps/mobile/lib/core/models/capture_models.dart:60-72` looked for nested `json['transcription']['transcript']` instead of `json['transcript']` & `json['languageCode']`. | Editable transcript fell back to `draft.title`, losing the user's actual spoken words and dropping detected Indian language before Bulbul TTS playback. |
| **V-02** | **Critical** | Editing an existing task via `ReviewScreen` creates a **duplicate** task | `apps/mobile/lib/main.dart` opens `ReviewScreen` for existing `TODO` tasks and `"Adjust plan or blocker"`, and `ReviewScreen` always calls `POST /api/tasks/confirm` instead of `PATCH /api/tasks/:id`. | Every edit creates a duplicate row in SQLite instead of updating the task. |
| **V-03** | **High** | Tapping `"Start Focus"` on a different task silently shows the old active session | `apps/mobile/lib/features/focus/focus_session_screen.dart` `_bootstrap()` loads `getActiveSession()` and never warns when `active.taskId != widget.taskIdToStart`. | Confusing UX — user expects the task they tapped, sees a different task's timer. |
| **V-04** | **High** | Relative dates without exact times force ISO-8601 timestamps & hide dates in Review | `apps/backend/src/modules/tasks/task-understanding.service.ts:139-141` only has a single `dueAt` ISO timestamp field (conflating intended work date, hard deadline, and exact time). `ReviewScreen` never displays or lets users edit the extracted date. | Saying *"finish my assignment tomorrow"* cannot distinguish "intended tomorrow, no exact time" from a hard deadline timestamp, and users cannot correct dates during review. |
| **V-05** | **High** | End Session crash (`TextEditingController` disposed during exit animation) + duplicate `session_progress` row | **Fixed in commit `59d15e1`**, pending live physical-device verification on `10BG5A08PR007J7`. | Pressing End Session threw controller disposal errors and double-wrote progress on complete. |
| **V-06** | **Medium** | `focus-sessions.routes.ts` shadows coaching routes on `/api/sessions` | In `apps/backend/src/app.ts`, both `focus-sessions.routes.ts` and `sessions.routes.ts` mount on `/api/sessions` with overlapping `POST /:id/progress` and `POST /:id/complete`. | Coaching-session API calls hit the focus router. Mobile currently uses focus routes exclusively so it works today, but remains backend debt. |

---

## 2. Verified Gaps (Connected Backend or Missing Features)

| ID | Priority | Gap | Evidence | Impact |
| --- | --- | --- | --- | --- |
| **G-01** | **High** | Gmail is connected in DB & backend has search/extract/draft/approve/send/reconcile, but mobile only shows OAuth status pill | `apps/mobile/lib/features/profile/profile_screen.dart` vs `apps/backend/src/routes/gmail.routes.ts` | Users cannot turn obligation emails into tasks or draft replies inside Unstuck yet. |
| **G-02** | **Medium** | Missing `GET /api/gmail/drafts/:id` (and `GET /api/gmail/drafts`) | `apps/backend/src/routes/gmail.routes.ts` | Mobile cannot reload a saved draft by ID after app restart. |
| **G-03** | **Medium** | Home Dashboard does not display the recommended calendar window (`localStart–localEnd`) or `explanation` | `apps/mobile/lib/features/home/home_screen.dart` ignores `RecommendedTaskItem.explanation` and `slot` time range | Calendar influences task ranking, but the user doesn't *see* the concrete time window. |
| **G-04** | **Medium** | Language picker persists `languageCode`, but UI strings are still English-only and `CaptureApi.understandText`/`understandVoice` don't pass the chosen `languageCode` | `apps/mobile/lib/core/services/capture_api.dart`, `apps/mobile/lib/features/capture/capture_screen.dart` | Multilingual support is currently partial (auto-detect via Saaras works; static UI localization & preferred-language propagation are missing). |
| **G-05** | **Medium** | Profile lacks avatar/cover image selection & bio description | `apps/mobile/lib/features/profile/profile_screen.dart` | Local name & prefs work, but full profile identity (avatar, banner, bio) is not yet implemented. |
| **G-06** | **Low** | Single-user MVP (`U-006`) — no multi-user auth, no `Sign out`, no `On time %` metric, no `DELETE /api/tasks/:id` | `apps/backend/src/db/database.ts`, `task.types.ts` | Acceptable for single-student hackathon demo; keep UI honest. |
| **G-07** | **Low** | Google Calendar is read-only (no focus-block event writes) | `apps/backend/src/modules/calendar/calendar.client.ts` | Documented intentional MVP boundary. |

---

## 3. Verified Live Integrations (Working End-to-End from Physical Phone)
- **Saaras v4 (STT):** 4 live calls succeeded (`554ms–5886ms`).
- **Sarvam 105B (Task Understanding):** 4 live calls succeeded (`442ms–858ms`; 1 transient `502 INVALID_MODEL_RESPONSE` observed).
- **Bulbul v3 (TTS):** 2 live calls succeeded (`918ms–1120ms`).
- **Gmail OAuth:** live DB `connected` (`2400031804cseelge@gmail.com`, minimal scopes).
- **Google Calendar OAuth:** live DB `connected` (`2400031804cseelge@gmail.com`, `calendar.events`).
- **SQLite Persistence:** real tasks and focus sessions created from the physical Android device (`task-911.log` + `/api/sessions/history`).
