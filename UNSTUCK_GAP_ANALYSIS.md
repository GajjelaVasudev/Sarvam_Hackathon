# Unstuck Mobile App — Gap Analysis & Blockers

> **As-of date:** 2026-12-27
> **Purpose:** Clearly separate environment blockers, backend bugs/gaps, UI/backend mismatches, and Stitch design inconsistencies before mobile implementation begins.

---

## 1. Critical Blockers (Resolve First)

| ID | Category | Issue | Severity | Resolution |
| --- | --- | --- | --- | --- |
| **B-01** | Environment | **Flutter SDK not on `PATH`** (`flutter --version` throws `CommandNotFoundException` on Windows) | **Blocker** | Install Flutter SDK or add its `bin/` directory to `PATH` and verify `flutter doctor` before Phase 1 |
| **B-02** | Backend bug | **Shadowed routes on `/api/sessions`:** In `apps/backend/src/app.ts`, `focus-sessions.routes.ts` mounts before `sessions.routes.ts`. Both register `POST /api/sessions/:id/progress` and `POST /api/sessions/:id/complete` with different Zod schemas and DB row filters (`focus_status IS NOT NULL` vs coaching sessions). | **High** | Move focus session routes to `/api/focus-sessions` **or** disambiguate coaching vs focus routes before heavy mobile integration |
| **B-03** | Design trace | **Stitch reference files not saved in repo:** `design/stitch/{assets,references,screens}/` contain only `.gitkeep` (spec was pasted inline in chat). | **Medium** | Save the Developer Handoff spec + exported HTML/SVG/image assets into `design/stitch/references/` so team members and future sessions share one source of truth |

---

## 2. Backend Capability Gaps vs Stitch Screens

| ID | Screen(s) | Gap | Severity | Recommended Handling |
| --- | --- | --- | --- | --- |
| **G-01** | Gmail Assist (companion to `07` / `01`) | Missing `GET /api/gmail/drafts/:id` (and `GET /api/gmail/drafts`) | **Medium** | Add read endpoints before building mobile draft preview/reload |
| **G-02** | `01`, `07` | No Google Calendar **focus-block write** endpoints (`POST` create event / approval gate) | **Low (post-MVP)** | Current backend is read-only events + free slots; keep MVP read-only unless focus-block booking is scoped |
| **G-03** | `01`, `07` | No user authentication / multi-user model (`U-006`). Gmail & Calendar use singleton `id = 'default'`; `tasks` and `sessions` have no `user_id`. | **Medium (post-hackathon blocker for multi-user)** | Acceptable for single-student hackathon demo; keep `Sign out` / `Account settings` honest (or local-reset only) and document single-user scope |
| **G-04** | `01` | No notifications endpoint/table for header bell badge | **Low** | Omit unread dot when no notification source exists, or render local reminder/status sheet |
| **G-05** | `07` | No `On time %` metric (`tasks` has no `completed_at` column to compare with `due_at`) | **Low** | Compute `This week` (`activeSeconds`) and `Completed` (`DONE` count) from real APIs; do not hardcode `100%` |
| **G-06** | `01`, `05` | No `totalParts` denominator for `Completed 3 / 5 parts` progress bars | **Low** | Show actual `completedWork.length` entries recorded and `remainingWork` text instead of inventing a percentage denominator |
| **G-07** | `06` | No `DELETE /api/tasks/:id` endpoint | **Low** | MVP can use `PATCH /api/tasks/:id` (`DONE` / `PARKED`); add `DELETE` only if user-facing delete is required |
| **G-08** | `02` | Voice endpoints accept JSON base64 (`8mb` route limit), not binary `multipart/form-data` | **Low** | Works cleanly for <=30s compressed audio (WAV/M4A); enforce <=30s & size check client-side before base64 encoding |
| **G-09** | `07` | No persisted backend preferences API (`Language`, `Gentle nudges`, `Theme`) | **Low** | Store locally in `SharedPreferences`; pass `languageCode` on Saaras/Bulbul API calls |
| **G-10** | Root config | Root `.env.example` lacks keys present in `apps/backend/.env.example` (`TOKEN_ENCRYPTION_KEY`, `GOOGLE_CALENDAR_REDIRECT_URL`, `SAARAS_MODEL`, `BULBUL_MODEL`, `SQLITE_DB_PATH`) | **Low** | Keep using `apps/backend/.env.example` as canonical; sync root `.env.example` during doc cleanup |
| **G-11** | Live verification | Live Gmail send has **0 rows** in `gmail_send_attempts` (1 draft exists in DB) | **Medium (demo risk)** | Run one controlled live approved-send test before final hackathon judging |

---

## 3. UI / Data Model Mismatches

| ID | Area | Stitch Spec | Backend Reality | Impact |
| --- | --- | --- | --- | --- |
| **M-01** | Blocker taxonomy (`03`, `05`, `06`) | 4 chips (`Overwhelmed`, `Unclear start`, `Low energy`, `Perfectionism`) | 7 enum values (`OVERWHELM`, `UNCERTAINTY`, `LOW_ENERGY`, `FEAR_PERFECTIONISM`, `BOREDOM`, `DISTRACTION`, `OTHER`) | Add overflow selector so AI-detected `BOREDOM`/`DISTRACTION`/`OTHER` are preserved |
| **M-02** | Priority levels (`03`, `06`) | 3 levels (`High`, `Medium`, `Low`) | 4 enum values (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`) | Preserve `CRITICAL` on read/edit without silently downgrading |
| **M-03** | Task filter tabs (`06`) | First tab `Today` (`data-filter="all"`) shows future tasks | `tasks` has real `dueAt` and `status` fields | Add explicit `All` tab or filter `Today` honestly by date/`IN_PROGRESS` |
| **M-04** | Gmail/Calendar status (`07`) | Google Calendar pill is static `Connected` | Both `/api/calendar/status` and `/api/gmail/status` return real live state | Drive **both** pills from backend status endpoints |
| **M-05** | `03` → `04` handoff | Hardcoded `DBMS Assignment` / `25m` / `18:42` in prototype | `POST /api/sessions/start` returns real `taskId`, `title`, `plannedMinutes`, `activeSeconds` | Wire real state through router arguments + `active` session lookup |

---

## 4. Stitch Design Inconsistencies Carried Forward

All 9 items documented in Section 4 of the Stitch Developer Handoff Specification are addressed with proposed resolutions in [UNSTUCK_IMPLEMENTATION_PLAN.md](file:///c:/Users/vgajj/Desktop/Sarvam_Hackathon/UNSTUCK_IMPLEMENTATION_PLAN.md#L79-L93):

1. Dark mode implemented only on `08 · Splash` → implement `ThemeData.dark()` globally from Phase 1.
2. Primary CTA shape (`rounded-md` vs `rounded-full`) & fill (`electric-cyan` vs `deep-slate`) alternation → standardize by CTA role.
3. `backdrop-filter` applied inconsistently across `01–05`, `06–07/10–13`, and `09` → isolate blur on background-only layers for Android crispness.
4. Bottom dock blur (`10px` / `14px` / `18px`) & opacity variance → unify into one `UnstuckBottomDock`.
5. Fake status bar present on `01–07`, omitted on `08–13` → remove fake status bars, use real `SafeArea`.
6. Legacy `VoicePermission.html` link in `02 · Capture` → replace with `11 · Overlays` in-app mic permission sheet.
7. `06 · Tasks` `Today` filter mismatch → separate `All` vs `Today`.
8. Unwired transitions & static controls (`08` auto-route, `03`→`04` state, `01` bell, `07` rows) → wire real flows and handle unbacked items honestly.
9. Artboard height (`390×884` metadata vs `390×844` HTML) → use responsive `LayoutBuilder` + `SafeArea`.
10. `title-lg`/`title-md` font mismatch (`Manrope` in `tailwind.config.js` vs `Sora` in `DESIGN.md`) → confirm choice (proposed: `Manrope` for `title-*`).

---

## 5. Technical Debt & Documentation Drift

- **Stale docs:** `README.md`, `IMPLEMENTATION_STATUS.md`, `DECISIONS.md`, and `docs/ARCHITECTURE.md` still lag behind commit `150cc4d` (captured in [UNSTUCK_PROJECT_CONTEXT.md](file:///c:/Users/vgajj/Desktop/Sarvam_Hackathon/UNSTUCK_PROJECT_CONTEXT.md)).
- **`node:sqlite` experimental warning:** Safe for hackathon MVP on Node 22.18; migrate to PostgreSQL post-hackathon.
- **No `Gmail` dedicated Stitch screen:** Gmail OAuth is on `07 · Profile`, and the backend supports search/extract/draft/approve/send/reconcile — adding a clean bottom-sheet / modal flow reuses existing `GlassSurface` + `Overlays` tokens without inventing a new visual language.
