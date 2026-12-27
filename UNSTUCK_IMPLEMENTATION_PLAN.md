# Unstuck Mobile App — Implementation Plan

> **Status:** Planning only (audit complete, awaiting approval before code/dependency/DB changes)
> **As-of date:** 2026-12-27
> **Backend baseline:** Commit `150cc4d` on `main` (`111/111` automated tests passing)
> **UI source of truth:** Stitch Developer Handoff & Implementation Specification (13 canonical screens `01`–`13`, Unstuck Cyan design system)
> **Companion documents:** [UNSTUCK_SCREEN_API_MAPPING.md](file:///c:/Users/vgajj/Desktop/Sarvam_Hackathon/UNSTUCK_SCREEN_API_MAPPING.md), [UNSTUCK_GAP_ANALYSIS.md](file:///c:/Users/vgajj/Desktop/Sarvam_Hackathon/UNSTUCK_GAP_ANALYSIS.md), [UNSTUCK_PROJECT_CONTEXT.md](file:///c:/Users/vgajj/Desktop/Sarvam_Hackathon/UNSTUCK_PROJECT_CONTEXT.md)

---

## 1. Repository & Environment Reality Check

| Area | Actual State | Impact on Plan |
| --- | --- | --- |
| `apps/mobile/` | Empty (`.gitkeep` only — no `pubspec.yaml`, no Flutter/Dart code) | Clean greenfield Flutter initialization required in Phase 1 |
| `design/stitch/` | Empty (`.gitkeep` only inside `assets/`, `references/`, `screens/`) | Save the pasted Stitch spec + exported HTML/image assets here for team traceability |
| Flutter SDK | `flutter` **not found on `PATH`** on this Windows machine (`CommandNotFoundException`) | **Environment blocker** — must install or add Flutter SDK to `PATH` before `flutter create` / build / test |
| Backend (`apps/backend/`) | Active Node.js 22 + Express + TypeScript + `node:sqlite` (migrations `001`–`008`), 5 runtime deps (`express`, `zod`, `dotenv`, `helmet`, `cors`) | Ready for core hackathon demo loop, with targeted backend fixes noted in Gap Analysis |
| Live services configured | `SARVAM_API_KEY`, Gmail OAuth (`connected`), Calendar OAuth (`connected`), `TOKEN_ENCRYPTION_KEY` in `apps/backend/.env` | Keep **all** keys and OAuth tokens exclusively on the backend; mobile only holds `API_BASE_URL` |

---

## 2. Recommended Mobile Architecture

**Stack:** Flutter (Dart) with a **feature-first layered architecture** matching the existing single-backend modular philosophy — minimal dependencies, zero secret exposure, real backend APIs from day one.

### 2.1 Proposed Directory Structure (`apps/mobile/`)

```text
apps/mobile/
├── assets/
│   ├── fonts/                   # Sora (700) + Manrope (500, 600) bundled or loaded cleanly
│   └── images/                  # Avatar / brand assets
├── shaders/
│   └── unstuck_orb.frag         # GLSL FragmentShader for 02 · Capture orb (per Stitch spec)
├── lib/
│   ├── main.dart                # Bootstrap, theme/router wiring, error boundary
│   ├── app/
│   │   ├── router.dart          # GoRouter routes for 01–09 (+ dev/showcase routes optional)
│   │   ├── theme/
│   │   │   ├── unstuck_colors.dart     # Light + Dark ColorScheme & custom tokens
│   │   │   ├── unstuck_typography.dart # Sora + Manrope TextTheme + tabular-nums helpers
│   │   │   ├── unstuck_spacing.dart    # gutter-xs..xl, section, page-margin, radii
│   │   │   ├── unstuck_motion.dart     # 140ms / 220ms / 140ms curves
│   │   │   └── unstuck_theme.dart      # ThemeData.light() & ThemeData.dark()
│   │   └── config/
│   │       └── app_config.dart         # --dart-define=API_BASE_URL=... (no secrets!)
│   ├── core/
│   │   ├── network/
│   │   │   ├── api_client.dart         # HTTP client, timeouts, envelope parser, error mapping
│   │   │   └── api_exception.dart      # Typed errors matching backend error.code
│   │   ├── storage/
│   │   │   └── local_prefs.dart        # onboardingCompleted, themeMode, gentleNudges, language
│   │   ├── audio/
│   │   │   ├── audio_recorder.dart     # Mic permission + record <=30s -> base64 (Saaras v4)
│   │   │   └── audio_player.dart       # Play base64 mp3/wav (Bulbul v3)
│   │   └── widgets/                    # Shared Stitch primitives (built ONCE)
│   │       ├── unstuck_canvas.dart           # Gradient + sculpted ribbon backdrop (2.1)
│   │       ├── unstuck_bottom_dock.dart      # 5-col frosted dock + 52x52 FAB (2.2)
│   │       ├── glass_surface.dart            # Light/dark/hero/pill cards (Android-safe) (2.3)
│   │       ├── unstuck_button.dart           # Primary Cyan / Dark Slate / Secondary / states (2.4)
│   │       ├── unstuck_input.dart            # Standard / focused / error input (2.5)
│   │       ├── unstuck_overlays.dart         # Dialog, bottom sheet, 3 toast variants (2.6)
│   │       ├── unstuck_wordmark.dart         # unstuck. + 6x6px cyan square
│   │       └── unstuck_loading_states.dart   # Shimmer skeleton, hero progress bar, rows (10)
│   └── features/
│       ├── splash_onboarding/   # 08 · Splash, 09 · Onboarding (1–3)
│       ├── home/                # 01 · Home Dashboard
│       ├── capture/             # 02 · Voice & Text Capture + GLSL orb + 6-state machine
│       ├── review/              # 03 · Task Understanding & Review
│       ├── focus/               # 04 · Focus Session (264px dial, r=110, pause/resume/end)
│       ├── restart/             # 05 · Progress & Restart (continuity timeline)
│       ├── tasks/               # 06 · Task Management (search, filters, grouped sections)
│       ├── profile/             # 07 · Profile, Calendar/Gmail OAuth status, preferences
│       └── gmail_assist/        # Optional modal/sheet flow for inbox search -> draft -> approve -> send
└── test/                        # Widget tests, API client tests, state/controller tests
```

### 2.2 Minimal Dependency Strategy

Only adopt packages that solve a concrete platform need:
- **Routing:** `go_router` (typed navigation between `01`–`09`, redirect guards for splash/onboarding, deep-link support for OAuth callback if used).
- **State management:** `flutter_riverpod` (or `provider` / `ChangeNotifier` — recommend `flutter_riverpod` for clean async API state, testable overrides, and zero global singletons).
- **Networking:** `http` or `dio` (recommend `dio` for timeouts, interceptors, and clean error normalization matching `{ success, data | error }`).
- **Local persistence:** `shared_preferences` (`unstuck_onboarding_completed`, `unstuck_theme`, `gentle_nudges`, `language_code`).
- **Audio:** `record` (voice capture to WAV/M4A <=30s) + `audioplayers` (play base64 mp3/wav from Bulbul v3) + `permission_handler` (microphone permission flow for Screen 11 sheet).
- **OAuth handoff:** `url_launcher` (open Google OAuth consent URL returned by `/api/calendar/auth/url` and `/api/gmail/auth/url`).
- **Typography & icons:** Bundled `Sora` & `Manrope` `.ttf` assets (preferred for offline reliability on demo devices) + `material_symbols_icons` (or `Material Symbols Outlined` font asset supporting `wght 100..700, FILL 0..1`).
- **Testing:** Built-in `flutter_test` + mocked HTTP adapter.

> **Security rule:** Never embed `SARVAM_API_KEY`, `GOOGLE_OAUTH_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`, or OAuth tokens in Flutter source, `.env` assets, or `shared_preferences`. Only pass `API_BASE_URL` via `--dart-define`.

---

## 3. Approved Design Decisions (Stitch Inconsistency Resolutions)

Locked in for Phase 1 implementation:

| # | Area | Approved Decision | Impact |
| --- | --- | --- | --- |
| 1 | **Primary & secondary CTA styles** | **`Electric Cyan` (`#00B4F0` + `#05080B` text)** for primary forward actions; **`Deep Slate` (`#0E1A24` + `#FFFFFF` text)** for secondary actions. **Pill-shaped (`rounded-full`, 9999px)** for full-width buttons; **rounded-rectangle (`rounded-md`, 14px)** for compact buttons. | Consistent visual hierarchy across `01`–`13` |
| 2 | **Bottom navigation dock blur** | Unify `UnstuckBottomDock` to **`14px` blur (`sigmaX/Y: 14.0`)** across all docked screens (`01, 04, 05, 06, 07, 10–13`). | Eliminates flicker/jump during tab transitions |
| 3 | **Android glass card rendering** | **Keep text-heavy glass cards crisp** — isolate `BackdropFilter` to background-only layers (`ClipRRect` in a `Stack`/`RepaintBoundary`) for hero/dock/sheets, and use non-blurred frosted gradients + `1px` white highlight border + subtle elevation shadow on scrollable list cards. | Prevents Android subpixel text blur & frame drops |
| 4 | **Screen dimensions & safe areas** | Never hardcode `844`/`884` height or draw fake `9:41` status bars. Use real **`SafeArea` + responsive `LayoutBuilder`**, preserving `20px` horizontal page margin (`page-margin`), `112px` bottom scroll padding on docked screens, and `SystemChrome.setSystemUIOverlayStyle` matching Light/Dark mode. | Correct rendering across notches, gesture bars, and Android aspect ratios |
| 5 | **`06 · Tasks` filter tabs** | Separate `All` from true `Today` filtering (`dueAt` is today OR `status == IN_PROGRESS`) alongside `In progress`, `Upcoming`, `Completed`. | Accurate semantics against real SQLite `dueAt` & `status` fields |
| 6 | **Light & Dark theme coverage** | Apply **consistent Light and Dark themes across all screens (`01`–`13`)** from Phase 1 via `ThemeData.light()` / `ThemeData.dark()` + `ThemeExtension<UnstuckPalette>`, persisted in `SharedPreferences('unstuck_theme')`. | Zero retroactive restyling; `#006689` on light, `#00B4F0` on dark |
| 7 | **Typography (`title-lg` / `title-md`)** | **`Sora`** for display and headlines (`display-*`, `headline-*`). **`Manrope`** for body text, titles, and labels (`title-*`, `body-*`, `label-*`). `tabular-nums` on all timers, counts, percentages, and durations. | Crisp legibility at mobile sizes; resolves config vs `DESIGN.md` conflict |
| 8 | **Legacy `VoicePermission.html` link in `02 · Capture`** | Replace with an in-app **Permission Bottom Sheet** reusing the `Allow mic` card component from `11 · Overlays`. | Removes dead prototype link |
| 9 | **Unwired transitions & static controls** | Wire `08`→`09` (if `!onboardingCompleted`) or `01`; pass confirmed `TaskRecord` + selected `plannedMinutes` directly into `04 · Focus` via `POST /api/sessions/start`; handle unbacked controls honestly with local preferences or in-app info sheets. | No dead buttons in demo |

---

## 4. Eight-Phase Implementation Roadmap

### Phase 0 (Pre-Flight): Environment & Small Backend Hardening
- **Dependencies:** None (prerequisite to running Flutter & avoiding route collisions).
- **Tasks:**
  1. Install/configure Flutter SDK on `PATH` and verify `flutter doctor`.
  2. Copy/export Stitch spec & visual references into `design/stitch/references/` (recommended for repo hygiene).
  3. Fix backend `/api/sessions` route shadowing (`focus-sessions.routes.ts` vs `sessions.routes.ts` in `apps/backend/src/app.ts`) — **requires separate approval before modifying backend**.
  4. Add `GET /api/gmail/drafts` & `GET /api/gmail/drafts/:id` (optional for MVP, required if previewing persisted Gmail drafts in mobile).
- **Acceptance criteria:** `flutter doctor` passes; backend `npm test` stays green (`111+` passing).

### Phase 1: Mobile Foundation & Design System (**Implemented & Verified**)
- **Dependencies:** Phase 0 (Flutter SDK ready).
- **Files/modules:** `apps/mobile/pubspec.yaml`, `lib/main.dart`, `lib/app/theme/*`, `lib/app/config/app_config.dart`, `lib/core/network/*`, `lib/core/storage/local_prefs.dart`, `lib/core/widgets/*` (all 2.1–2.6 primitives).
- **Backend integration:** `GET /health` connectivity check (`ApiClient.checkHealth()`).
- **Status (2026-12-27):** Complete — minimal dependencies (`dio 5.11.1`, `shared_preferences 2.5.6`, `google_fonts 9.0.0`); Light & Dark themes; Sora/Manrope typography; `UnstuckCanvas`, `GlassSurface`, `UnstuckButton`, `UnstuckInput`, `UnstuckBottomDock` (`14px` blur), `UnstuckOverlays`, `UnstuckWordmark`; `ApiClient` & `LocalPrefs`; 12/12 Phase 1 tests passing.
- **Acceptance criteria:**
  - All Unstuck Cyan color, typography (`Sora` + `Manrope` + `tabular-nums`), spacing, radius, and motion tokens encoded in `ThemeData.light()` & `ThemeData.dark()`.
  - Shared `UnstuckCanvas`, `UnstuckBottomDock`, `GlassSurface`, `UnstuckButton`, `UnstuckInput`, `UnstuckOverlays` implemented once and covered by widget tests.
  - Typed `ApiClient` parses `{ success, data }` and `{ success: false, error: { code, message } }` cleanly with timeouts and zero secrets.
  - `flutter analyze --no-fatal-infos` (0 errors, 0 warnings) and `flutter test` pass.

### Phase 2: Splash Screen & Onboarding (`08`, `09`) (**Implemented — Tests Passing**)
- **Dependencies:** Phase 1.
- **Files/modules:** `lib/features/splash_onboarding/splash_screen.dart`, `lib/features/splash_onboarding/onboarding_screen.dart`, launch routing in `lib/main.dart`, `test/splash_onboarding_test.dart`.
- **Backend integration:** None (client-only `LocalPrefs`: `unstuck_onboarding_completed`, `unstuck_theme`).
- **Status (2026-12-27):**
  - `SplashScreen` (`08_splash_light_dark`) animates 6 floating frosted glass productivity icons (calendar, mail, clock, checklist, book, focus target) converging along smooth curves into the 3-part geometric Unstuck emblem, reveals lowercase `unstuck.` and `"Get unstuck. Get moving."`, supports Light/Dark toggle & crossfade, and respects `MediaQuery.disableAnimations`.
  - `OnboardingScreen` (`09_onboarding_flow_1_3`) implements all 3 Stitch steps (`"Too much on your mind?"`, `"Find your first step."`, `"Make progress. Pick up anytime."`) with isolated glass stage, animated Step 1 waveform / Step 3 progress bar, interactive dots, `Back`, `Next`, `Skip`, and `Get Started`.
  - First launch: `Splash` → `Onboarding` (persists completion) → temporary `_FoundationShell`.
  - Returning launch: `Splash` → temporary `_FoundationShell` (until Phase 3 Home Dashboard).
  - Validation: `flutter analyze --no-fatal-infos` (0 errors, 0 warnings; 18 Flutter 3.50 `material.dart` deprecation infos), `flutter test --concurrency=1` **16/16 passing**.
  - **APK build blocker (disk space):** ARM64 `assembleDebug` reached final native-lib packaging (`:jni:stripDebugDebugSymbols` / `:app:mergeDebugNativeLibs`) before failing with `No space left on device` on **`C:` (0.59 GB free)**. `G:` has **113.86 GB free**. Free ~5–10 GB on `C:` (or move the repo / redirect `buildDir` to `G:`) and re-run `flutter build apk --debug --target-platform android-arm64`.
- **Remaining:** `GoRouter` navigation graph (can be introduced cleanly in Phase 3 alongside `01 · Home` and `06 · Tasks`) and ARM64 APK packaging once `C:` has free space.

### Phase 3: Home Dashboard & Task Management (`01`, `06`) (**Implemented & Verified**)
- **Dependencies:** Phase 2.
- **Files/modules:**
  - `lib/core/models/unstuck_models.dart`
  - `lib/core/services/unstuck_api.dart`
  - `lib/features/home/home_screen.dart`
  - `lib/features/tasks/tasks_screen.dart`
  - `lib/main.dart` (tabbed shell with `UnstuckBottomDock`)
  - `test/home_tasks_test.dart`
- **Backend integration (100% real endpoints, zero invented APIs):**
  - `01 · Home`: `GET /api/calendar/free-slots`, `GET /api/calendar/events/today`, `POST /api/calendar/recommendations`, `GET /api/tasks`, `GET /api/tasks/:id/restart-context`.
  - `06 · Tasks`: `GET /api/tasks`, `PATCH /api/tasks/:id`.
- **Splash animation fix (2026-12-27):**
  - Fixed cold-start race in `splash_screen.dart` (added brief `120ms` frame-settle delay after first frame + status-listener completion advance instead of wall-clock timer racing startup).
  - Extended convergence sequence to `3000ms` with wider frosted glass icon arcs, drifting glass planes, and Stitch `Replay` + `Dark/Light` controls.
  - Preserved `MediaQuery.disableAnimations` reduced-motion accessibility.
- **Documented gaps (not faked):**
  - No user profile name/avatar API (`U-006`) → greeting uses real time-of-day (`Good morning.` / `Good afternoon.` / `Good evening.`).
  - No notifications endpoint → header bell shows an honest info toast.
  - No `totalParts` denominator on `tasks` / `restart-context` → resume card displays real logged progress entry count (`N logged`).
  - No `DELETE /api/tasks/:id` endpoint → tasks support status completion (`PATCH /api/tasks/:id`).

### Phase 4: Voice & Text Capture + Task Understanding (`02`, `03`) (**Implemented — 22/22 Tests Passing**)
- **Dependencies:** Phases 1–3, microphone permission handling (`permission_handler`), `record`, `audioplayers`, `path_provider`.
- **Files/modules:**
  - `shaders/unstuck_orb.frag`
  - `lib/features/capture/unstuck_orb.dart`
  - `lib/core/models/capture_models.dart`
  - `lib/core/services/capture_api.dart`
  - `lib/features/capture/capture_screen.dart`
  - `lib/features/review/review_screen.dart`
  - `test/capture_review_test.dart`
- **Backend integration (100% real Sarvam endpoints):**
  - `02 · Capture`: `POST /api/tasks/understand` (Sarvam 105B), `POST /api/tasks/understand/voice` (Saaras v4 → Sarvam 105B), `POST /api/speech/synthesize` (Bulbul v3 on-demand playback).
  - `03 · Review`: `POST /api/tasks/confirm` (idempotent save with edited title, description, blocker, priority, duration, and first action).
- **Connectivity & Splash fixes (2026-12-27):**
  - Removed `Replay` and `Dark`/`Light` test controls from `SplashScreen` while preserving the 6-icon convergence animation, wordmark, tagline, auto-advance, and reduced-motion accessibility.
  - Added `INTERNET`, `RECORD_AUDIO` permissions in `main/AndroidManifest.xml`, and `usesCleartextTraffic="true"` in `debug/AndroidManifest.xml`.
  - Verified live backend endpoints (`health`, `tasks`, `calendar/free-slots`, `calendar/events/today`, `calendar/recommendations`) and configured physical-device URL exclusively via `--dart-define=API_BASE_URL=http://<LAN_IP>:3000` (never hardcoded).
- **Android build fix:** bumped `compileSdk = 37` (for `permission_handler_android`) and set `kotlin.incremental=false` (fixes Windows incremental cache lock error).

### Phase 5: Focus Session & Progress Continuity (`04`, `05`) (**Implemented — Verifying**)
- **Dependencies:** Phases 3–4.
- **Files/modules:**
  - `lib/core/models/focus_models.dart`
  - `lib/core/services/focus_api.dart`
  - `lib/features/focus/focus_session_screen.dart`
  - `lib/features/restart/restart_screen.dart`
  - `lib/main.dart` (wires Focus & Restart into real shell)
  - `test/focus_restart_test.dart`
- **Backend integration (100% verified real endpoints):**
  - `04 · Focus`: `GET /api/sessions/active`, `POST /api/sessions/start`, `PATCH /api/sessions/:id/pause`, `PATCH /api/sessions/:id/resume`, `POST /api/sessions/:id/progress`, `POST /api/sessions/:id/interrupt`, `POST /api/sessions/:id/complete`.
  - `05 · Restart`: `GET /api/sessions/:id/restart-context`, `GET /api/tasks/:id/restart-context`.
- **Orb & Aurora corrections (2026-12-27):**
  - Replaced GLSL orb with canonical **520-particle Fibonacci sphere** (`CustomPainter`, curved diagonal bands, depth sorting, cyan/slate/black tones) exclusively on Screen `02 · Capture`. Deleted unused `shaders/unstuck_orb.frag`.
  - Added canonical Stitch `02` bottom wavy aurora (`#00B4F0`, `#00E5C8`, `#7ADBFD`, subtle `#7C5CFF`), active ONLY during `Listening` & `Speaking`.
  - Rebuilt ARM64 debug APK with USB-forwarded `--dart-define=API_BASE_URL=http://127.0.0.1:3000`.
  - Added `STITCH_VISUAL_FIDELITY.md` checklist covering all 13 canonical screens.

### Phase 6: Profile & External Integrations (`07` + OAuth Controls) (**Implemented — Verifying**)
- **Dependencies:** Phases 1–3, `url_launcher`.
- **Files/modules:**
  - `lib/core/models/integration_models.dart`
  - `lib/core/services/integrations_api.dart`
  - `lib/features/profile/profile_screen.dart`
  - `lib/core/storage/local_prefs.dart` (`displayName`, `defaultFocusMinutes`, `themeMode`, `languageCode`, `gentleNudgesEnabled`)
  - `test/profile_integrations_test.dart`
- **Backend integration (real OAuth status, auth URL, disconnect — zero tokens in Flutter):**
  - `GET /api/calendar/status`, `GET /api/calendar/auth/url`, `POST /api/calendar/disconnect`
  - `GET /api/gmail/status`, `GET /api/gmail/auth/url`, `POST /api/gmail/disconnect`
  - `GET /api/sessions/history` + `GET /api/tasks` (honest weekly focus time & completed tasks count)
- **Voice Capture UX refinements (2026-12-27):**
  - Removed all visible technical state labels (`Idle`, `Listening`, `Thinking`, `Speaking`, `Disabled`) from `CaptureScreen`.
  - Upgraded `UnstuckOrb` to continuous phase accumulation + smooth per-frame parameter lerping (zero jumps/resets).
  - Refined atmospheric aurora lighting to soft multi-layered drifting radial gradients (`Listening: 1.0`, `Processing: 0.42`, `Speaking: 0.78`, violet undertone ≤ `0.14`).
- **Honest gaps (not faked):**
  - No `On time %` metric or multi-user `Sign out` (`U-006`) backend APIs exist yet.
  - Calendar remains read-only (no focus-block event writes on backend).

### Phase 7: Contextual Loading, Dialogs, Empty & Error States (`10`, `11`, `12`, `13`) (**Implemented — Verifying**)
- **Dependencies:** Phases 2–6.
- **Files/modules:**
  - `lib/core/widgets/unstuck_loading_states.dart` (`UnstuckShimmerBar`, `UnstuckHeroLoadingCard`, `UnstuckDashboardSkeleton`, `UnstuckLoadingRow`)
  - `lib/core/widgets/unstuck_empty_states.dart` (`UnstuckEmptyHeroCard`, `UnstuckRecoveryCard`)
  - `lib/core/widgets/unstuck_overlays.dart` + lifecycle-safe `_RecordProgressSheet` in `focus_session_screen.dart`
  - Wired into `home_screen.dart` & `tasks_screen.dart`
  - `test/supporting_states_test.dart`, regression tests in `test/focus_restart_test.dart`
- **End Session bug fix (2026-12-27):**
  - Root cause: `completedController.dispose()` / `nextActionController.dispose()` ran synchronously right after `showBottomSheet()` returned (while exit animation was still rendering TextFields) — causing `TextEditingController was used after being disposed`; plus `recordProgress` + `completeSession` duplicated progress rows on completion.
  - Fixed by extracting `_RecordProgressSheet` (`StatefulWidget` owning & safely disposing controllers), popping via sheet-local `context`, passing `summary` only once to `completeSession()`, and adding retryable error toasts without local fake completion.

### Phase 8: Dark Mode, Animations, Accessibility & Final Polish (`13` + QA)
- **Dependencies:** Phases 1–7.
- **Tasks:**
  1. Full visual QA pass of screens `01`–`12` in **both Light and Dark Mode** against Section 1.5 tokens.
  2. Verify `tabular-nums`, `Material Symbols` `FILL 0/1`, semantic labels (`Semantics`), min `44×44px` touch targets, and `prefers-reduced-motion` (`MediaQuery.disableAnimations`).
  3. Profile `02 · Capture` orb shader and `04 · Focus` dial on a real Android device (no jank, crisp non-blurred text on cards).
  4. Optional `13 · Component Interaction States` internal showcase route for QA sign-off (gated to debug builds).
  5. Live end-to-end demo rehearsal: Voice Capture → Review → Confirm → Calendar Recommendation → Focus → Interrupt → Restart → Gmail Assist.
- **Acceptance criteria:** `flutter analyze`, `flutter test`, and Android APK build succeed; end-to-end demo works against the live backend with zero hardcoded mock data substituting for implemented APIs.

---

## 5. Exact Recommended Implementation Sequence

1. **Pre-flight:** Install/verify Flutter SDK on `PATH` + archive Stitch specs into `design/stitch/references/`.
2. **Backend micro-fix (optional before Phase 4, recommended early):** Resolve `/api/sessions` route shadowing + add `GET /api/gmail/drafts/:id`.
3. **Phase 1:** Flutter scaffold + Unstuck Cyan design tokens (Light & Dark) + shared widgets + `ApiClient`.
4. **Phase 2:** `GoRouter` + `08 · Splash` + `09 · Onboarding`.
5. **Phase 3:** `01 · Home` + `06 · Tasks` wired to real backend APIs.
6. **Phase 4:** `02 · Capture` (GLSL orb + Saaras v4 + Bulbul v3) + `03 · Review` (Sarvam 105B draft → confirm).
7. **Phase 5:** `04 · Focus` + `05 · Restart` wired to Focus Session Engine & Restart Context.
8. **Phase 6:** `07 · Profile` (real Calendar/Gmail OAuth + stats + preferences) + Gmail draft/send sheet.
9. **Phase 7:** Wire `10` / `11` / `12` states across all real loading, empty, permission, and error paths.
10. **Phase 8:** Dark mode audit, accessibility, reduced-motion, Android perf profiling, and live demo verification.
