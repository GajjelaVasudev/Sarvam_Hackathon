# Unstuck Architecture

## Overview

Unstuck is a two-tier monorepo application:
- **`apps/mobile`**: Flutter Android client (presentation, local preferences, audio capture/playback, Dio HTTP client).
- **`apps/backend`**: Node.js + Express + TypeScript API server owning all business rules, SQLite persistence, Sarvam AI integrations, and Google OAuth tokens.

## High-Level System Layers

```mermaid
flowchart TB
  subgraph Mobile["Flutter Mobile (apps/mobile)"]
    UI["Feature Screens (Splash, Onboarding, Home, Capture, Review, Focus, Restart, Tasks, Profile)"]
    Widgets["Shared Widgets (UnstuckCanvas, GlassSurface, UnstuckButton, UnstuckBottomDock, UnstuckMicButton, UnstuckSpeakButton)"]
    Services["API Wrappers (UnstuckApi, CaptureApi, FocusApi, IntegrationsApi, VoiceRecorderService)"]
    Prefs["LocalPrefs (SharedPreferences)"]
  end

  subgraph Backend["Node.js + Express Backend (apps/backend)"]
    Routes["Express Routers (/api/tasks, /api/sessions, /api/speech, /api/calendar, /api/gmail, /api/agent)"]
    Domain["Services (TaskUnderstanding, NextStep, FocusSession, RestartContext, Intervention, Recommendation)"]
    DB[("SQLite (node:sqlite)")]
  end

  UI --> Widgets
  UI --> Services
  UI --> Prefs
  Services -->|"Dio JSON over HTTP"| Routes
  Routes --> Domain
  Domain --> DB
```

## Key Architectural Invariants

1. **Decoupled Completion Lifecycle:**
   - Ending a focus session (`POST /api/sessions/:id/complete`) defaults `markTaskDone` to `false`.
   - Individual `task_steps` completion is confirmed explicitly via `completedStepId` or `PATCH /api/tasks/:id/steps/:stepId`.
   - A parent task only becomes `DONE` when the user explicitly confirms full task completion.
2. **Reuse-First Credit Discipline:**
   - `NextStepService` checks `generation_idempotency_key` and existing unfinished steps (`IN_PROGRESS`/`TODO`) before calling Sarvam 105B.
3. **Deterministic Guardrails Around AI:**
   - Calendar availability, task recommendation ranking, state transitions, anti-repetition checks, and intervention strategy weighting are deterministic TypeScript code.
   - Sarvam 105B handles semantic understanding and contextual tailoring with strict Zod schema validation and explicit fallback/recovery states.
4. **Secret Isolation:**
   - Mobile only knows `API_BASE_URL` (passed at compile time via `--dart-define`).
   - Sarvam keys and AES-256-GCM encrypted Google OAuth tokens never leave the backend.
5. **Single-User MVP Scope:**
   - Local SQLite database with no multi-user authentication yet (`U-006`).
