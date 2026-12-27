# Unstuck — Prioritized Product Improvement Plan

> **As-of date:** 2026-12-27
> **Companion audit:** [UNSTUCK_PRODUCT_AUDIT.md](file:///G:/Development/Sarvam_Hackathon/UNSTUCK_PRODUCT_AUDIT.md)

---

## Staged Execution Sequence

| Stage | Scope | Priority | Status |
| --- | --- | --- | --- |
| **Stage 1** | Complete verified product audit (`UNSTUCK_PRODUCT_AUDIT.md` + this plan) | Critical | **Done** |
| **Stage 2** | Fix `V-01` (voice transcript & language parsing bug), `V-02` (edit-vs-create duplicate task bug), `V-03` (active-session task switch handling), and verify `V-05` (End Session fix) on physical phone `10BG5A08PR007J7` | Critical | **Done (APK installed; device check ready)** |
| **Stage 3** | Temporal understanding & Review UX (`V-04`): update backend Sarvam prompt so relative dates without times never invent exact times, surface extracted date & explanation on `ReviewScreen`, show real recommended Calendar window (`localStart–localEnd`) on Home (`G-03`) | High | **Done** |
| **Stage 4** | Real Profile identity (`G-05`): local avatar/cover image selection (`image_picker` / compression / persistence) + editable short bio | Medium | Planned |
| **Stage 4B** | Multi-session task progression & intelligent next-step generation (`task_steps` migration `009`/`010`, `NextStepService`, `POST /api/tasks/:id/next-step`, `RestartScreen` Next up + inline clarification, auto-created Step 1, independent step/task checkboxes) | Critical | **Done (live Sarvam 105B verified)** |
| **Stage 5** | Gmail Inbox Execution Assist (`G-01`, `G-02`): search task-related emails, extract obligations with Sarvam 105B, turn into draft task with source evidence, prepare/edit/approve/send reply drafts; add `GET /api/gmail/drafts/:id` | High | Planned |
| **Stage 6** | Multilingual Experience (`G-04`): pass `LocalPrefs.languageCode` into Saaras/Bulbul/Sarvam flows, add maintainable Flutter localization table for `en-IN`, `hi-IN`, `te-IN`, `ta-IN`, `kn-IN` | Medium | Planned |
| **Stage 7** | Blocker-Aware Intervention Depth (`011_stuck_interventions`, `InterventionService`, `/api/sessions/:id/stuck` routes, `"I'm stuck"` modal sheet for all 7 blockers with outcome tracking & same-session resume) | High | **Done (live Sarvam 105B verified)** |
| **Stage 8** | Final UX, reliability, dark-mode & physical-device QA pass | Low | Planned |

## Principles
- Fix real verified bugs before adding new surface area.
- Never invent API capabilities or fake backend persistence.
- Run `flutter analyze --no-fatal-infos`, `flutter test --concurrency=1`, and backend tests after every change.
- Commit cleanly locally using Conventional Commits; **never push to GitHub**.
