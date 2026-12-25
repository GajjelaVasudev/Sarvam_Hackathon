# Procrastination Execution Companion

> **Note:** *Procrastination Execution Companion* is a placeholder project name for our Sarvam AI Year-End Hackathon project.

## Problem Statement

Students frequently stall on everyday tasks even when they know what needs to be done. Most productivity tools only track tasks or send reminders—they do not diagnose why the student is avoiding the task, adapt the intervention, assist actual execution, verify progress, or preserve a clean place to restart later.

## Product Overview

An AI-powered companion for students designed to turn hesitation into tangible, verified progress across everyday tasks. It integrates Sarvam AI APIs alongside Gmail and Google Calendar (planned, with explicit user approval before external actions).

## Core Workflow

1. Capture the user's intention.
2. Understand why they are procrastinating.
3. Select a blocker-specific intervention.
4. Help execute the actual task.
5. Verify meaningful progress.
6. Preserve a restart point for later.

## Technology Stack

- **Backend:** Node.js, Express, TypeScript *(Phase 1 foundation implemented in `apps/backend/`)*
- **AI:** Sarvam AI APIs (`sarvam-105b` via `POST https://api.sarvam.ai/v2/chat/completions`)
- **Validation:** Zod
- **Mobile:** Flutter and Dart *(planned for a later phase)*
- **Integrations:** Gmail API, Google Calendar API (OAuth) *(planned for later phases)*
- **Database:** To be decided before persistence implementation

## Repository Structure

```text
project-root/
├── apps/
│   ├── backend/
│   └── mobile/
├── docs/
│   ├── PRODUCT_VISION.md
│   ├── AGENT_SPEC.md
│   ├── ARCHITECTURE.md
│   ├── INTEGRATIONS.md
│   └── SARVAM_AI_USAGE.md
├── design/
│   └── stitch/
│       ├── screens/
│       ├── assets/
│       └── references/
├── scripts/
├── .gitignore
├── .env.example
├── README.md
├── IMPLEMENTATION_STATUS.md
├── DECISIONS.md
└── LICENSE
```

## Development Status

Phase 1 backend foundation and Sarvam AI client are implemented in `apps/backend/`. Automated tests use mocked Sarvam responses. Live Sarvam API verification requires setting `SARVAM_API_KEY` in `apps/backend/.env`. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [DECISIONS.md](DECISIONS.md) for details.

## Backend Setup (Phase 1)

### 1. Install dependencies

```powershell
cd apps/backend
npm install
```

### 2. Configure environment

Copy `apps/backend/.env.example` to `apps/backend/.env` and set your `SARVAM_API_KEY` (never commit `.env`):

```powershell
Copy-Item .env.example .env
```

### 3. Run locally

```powershell
# Development server (watch mode)
npm run dev

# Build and run production output
npm run build
npm start
```

### 4. Test & verify

```powershell
# Type-check
npm run typecheck

# Automated tests (mocked — uses 0 Sarvam credits)
npm test

# Opt-in live Sarvam API smoke test (consumes a small number of credits)
npm run smoke:sarvam
```

## Phase 1 API Endpoints

### `GET /health`
Returns backend health status.

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "procrastination-companion-backend",
    "uptimeSeconds": 12,
    "timestamp": "2026-12-25T05:00:00.000Z"
  }
}
```

### `GET /api/diagnostics/sarvam`
Runs a minimal-token connectivity check against the configured Sarvam model (`sarvam-105b`) and returns a sanitized success or error response without exposing API keys or headers.

### `POST /api/agent/understand`
Analyzes a student's intention and returns Zod-validated structured output.

Request:

```json
{
  "intention": "I have been postponing writing my assignment because it feels overwhelming."
}
```

Example response shape:

```json
{
  "success": true,
  "data": {
    "task": "Write my assignment",
    "blocker": "OVERWHELM",
    "confidence": 0.92,
    "reason": "The user describes the assignment as overwhelming.",
    "clarificationNeeded": false,
    "clarificationQuestion": null,
    "suggestedFirstAction": "Open the assignment document and write one rough opening sentence."
  }
}
```

Allowed `blocker` values: `OVERWHELM`, `UNCERTAINTY`, `FEAR_PERFECTIONISM`, `BOREDOM`, `LOW_ENERGY`, `DISTRACTION`, `UNKNOWN`.

## Known Limitations (Phase 1)

- Live Sarvam API smoke test has not yet been executed in this workspace because `SARVAM_API_KEY` is not set.
- No database persistence, authentication, voice (STT/TTS), Gmail, Google Calendar, Flutter UI, or multi-step agent orchestration yet.

## Documentation

- [Product Vision](docs/PRODUCT_VISION.md)
- [Agent Specification](docs/AGENT_SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Integrations](docs/INTEGRATIONS.md)
- [Sarvam AI Usage Plan](docs/SARVAM_AI_USAGE.md)
