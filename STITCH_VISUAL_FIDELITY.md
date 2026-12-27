# Unstuck — Stitch Visual Fidelity & Animation Checklist

> **As-of date:** 2026-12-27
> **Source of truth:** `design/stitch/screens/01_*` through `13_*` (canonical exports)

## 1. Screen-by-Screen Status

| # | Canonical Screen | Flutter File | Visual Match | Animations & Aurora | Status |
| --- | --- | --- | --- | --- | --- |
| 01 | Home Dashboard | `lib/features/home/home_screen.dart` | High (wordmark, greeting, dark hero card, 112px ring, resume row, quick capture capsule) | Press/scale feedback, `RefreshIndicator`, ribbon backdrop (no aurora in Stitch `01`) | **Implemented** |
| 02 | Voice & Text Capture | `lib/features/capture/capture_screen.dart`, `unstuck_orb.dart` | High (clean stage without technical labels, 520-particle Fibonacci sphere, mic dock, Type fallback, in-app mic sheet) | **Continuous-phase 520-particle sphere** with smooth parameter lerping, **soft atmospheric bottom aurora** (`#00B4F0`, `#00E5C8`, `#7ADBFD`, subtle `#7C5CFF` ≤ `0.14`) across `Listening`/`Processing`/`Speaking`, reduced-motion respected | **Implemented** |
| 03 | Task Understanding & Review | `lib/features/review/review_screen.dart` | High (editable title/context/first step, blocker chips + `More...` for all 7 backend blockers, segmented Priority & Duration, pill CTAs) | Animated chip & segment transitions (`140ms`), ribbon backdrop | **Implemented** |
| 04 | Focus Session | `lib/features/focus/focus_session_screen.dart` | High (264px dial, r=110 track, 60 ticks, cyan remaining arc, quarter numerals `60/15/30/45`, `tabular-nums`, Pause/End controls) | Breathing radial halo (`4.4s`) paused when paused, smooth live countdown synced to backend on resume | **Implemented** |
| 05 | Progress & Restart | `lib/features/restart/restart_screen.dart` | High (saved status, logged time, blocker pill, segmented bar, continuity timeline, Continue/Adjust pill CTAs) | Breathing active node halo (`3.4s`), vertical cyan connector, reduced-motion respected | **Implemented** |
| 06 | Task Management | `lib/features/tasks/tasks_screen.dart` | High (header + active count + `+ Add task`, pill search, horizontal filter chips, grouped sections) | Animated filter chip active dot & transitions (`140ms`) | **Implemented** |
| 07 | Profile & Preferences | `lib/features/profile/profile_screen.dart` | High (cyan banner hero card, local editable name, real weekly/completed stats, Calendar & Gmail live status pills, Gentle nudges switch, Appearance/Language/Default duration) | Smooth pill/switch transitions, `RefreshIndicator`, resume re-poll after OAuth browser handoff | **Implemented** |
| 08 | Splash (Light & Dark) | `lib/features/splash_onboarding/splash_screen.dart` | High (3-part emblem, `unstuck.`, `"Get unstuck. Get moving."`, 4 glass planes; test controls removed) | 6 floating glass icons converging along curved arcs (`3000ms`), drifting glass planes, emblem unfold, reduced-motion respected | **Implemented** |
| 09 | Onboarding Flow (1–3) | `lib/features/splash_onboarding/onboarding_screen.dart` | High (all 3 canonical steps, isolated glass stage, dots, Back/Next/Skip/Get Started) | Animated Step 1 waveform, Step 3 progress bar fill (`750ms`), step `AnimatedSwitcher` transitions | **Implemented** |
| 10 | Contextual Loading States | `lib/core/widgets/unstuck_loading_states.dart` | High (`UnstuckShimmerBar`, `UnstuckHeroLoadingCard`, `UnstuckDashboardSkeleton`, `UnstuckLoadingRow`) | Calm `2.4s` opacity shimmer respecting `MediaQuery.disableAnimations`, wired into Home (`01`) & Tasks (`06`) | **Implemented** |
| 11 | Dialogs, Sheets & Toasts | `lib/core/widgets/unstuck_overlays.dart`, `_RecordProgressSheet` | High (dialog, lifecycle-safe bottom sheet, 3 toast variants) | Material enter/exit transitions, retryable error toasts | **Implemented** |
| 12 | Empty & Error States | `lib/core/widgets/unstuck_empty_states.dart` | High (`UnstuckEmptyHeroCard`, `UnstuckRecoveryCard`) | Wired into Home (`01`) & Tasks (`06`) with clear recovery actions | **Implemented** |
| 13 | Component Interaction States | Shared primitives in `lib/core/widgets/` | High | Button press/focus/loading/disabled, input focus/error, filter chips, switches | **Implemented** |

## 2. Aurora Lighting Locations (Strict Stitch Parity)
- **ONLY on Screen `02 · Voice & Text Capture`** — bottom-to-half-screen wavy aurora (`_VoiceAuroraBackdrop`), fading in strictly during **`Listening`** and **`Speaking`** states (`480ms` opacity transition), stopped under `MediaQuery.disableAnimations`.
- **Not** added to Home (`01`), Review (`03`), Focus (`04`), Restart (`05`), Tasks (`06`), Splash (`08`), or Onboarding (`09`), matching the canonical Stitch exports.

## 3. Intentional Engineering Differences from HTML Prototypes
- Removed fake `9:41` status bars and hardcoded `390×844` heights in favor of real Android `SafeArea` + responsive `LayoutBuilder`.
- Replaced legacy `VoicePermission.html` link in `02` with an in-app `Allow mic` permission bottom sheet (`11 · Overlays`).
- Replaced text-bearing `backdrop-filter` blur on list cards with crisp frosted gradients + 1px white highlight border to prevent Android subpixel text blur; isolated blur behind dock (`14px`) and modal sheets.
- Replaced hardcoded `3 / 5 parts` and `Vasudev` profile strings with real backend values (`N logged` progress notes, time-of-day greeting).
