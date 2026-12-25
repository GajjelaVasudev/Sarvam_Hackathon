# Architecture

> **Status:** Phase 4 implemented in `apps/backend/` (Sarvam 105B + Saaras STT + Bulbul TTS + deterministic agent policy + execution state machine + SQLite persistence + Gmail OAuth/API module). Live Gmail verification awaits Google Cloud credentials. Flutter UI and Google Calendar remain deferred.

## Implemented vs. Proposed

| Layer / Component | Status | Notes |
| --- | --- | --- |
| Repository structure & docs | **Implemented** | Folder layout, tracking files, `.gitignore`, `.env.example`, `LICENSE` |
| Backend foundation (`apps/backend/`) | **Implemented** | Node.js, Express, TypeScript, Zod, Helmet, CORS, centralized error handling |
| Sarvam 105B (`src/modules/sarvam/`) | **Implemented & Live-Verified** | `POST https://api.sarvam.ai/v2/chat/completions` (`reasoning_effort: "none"`) |
| Saaras STT (`src/modules/saaras/`) | **Implemented** | `POST https://api.sarvam.ai/speech-to-text` (`saaras:v4`, `multipart/form-data`) |
| Bulbul TTS (`src/modules/bulbul/`) | **Implemented** | `POST https://api.sarvam.ai/text-to-speech` (`bulbul:v3`, base64 audio) |
| Agent policy & state machine | **Implemented** | `intervention.policy.ts`, `session.state-machine.ts`, `SessionRepository` |
| API Routes | **Implemented** | `/health`, `/api/diagnostics/sarvam`, `/api/agent/understand`, `/api/speech/*`, `/api/sessions/*` |
| Automated tests (mocked & SQLite) | **Implemented** | `node:test` + `tsx`, zero live credits consumed |
| Mobile client (`apps/mobile/`) | **Proposed** | Flutter and Dart (later phase) |
| Database | **Implemented (SQLite MVP)** | `src/db/database.ts` + `src/db/sqlite-session.store.ts` (`node:sqlite`, WAL mode, migrations); swappable to PostgreSQL via `SessionRepository` |
| Gmail integration (`src/modules/gmail/`) | **Implemented (Pending Live OAuth)** | Google OAuth 2.0, encrypted tokens (AES-256-GCM), search, Sarvam untrusted email parsing, drafts, explicit approval send + verification |
| Google Calendar | **Proposed** | Phase 5 |

## Backend Module Structure (`apps/backend/src/`)

```text
src/
├── config/env.ts                     # Zod-validated env config (105B, Saaras, Bulbul)
├── modules/
│   ├── sarvam/                       # Sarvam 105B client, service, types, shared errors
│   ├── saaras/                       # Saaras STT client, service, types
│   ├── bulbul/                       # Bulbul TTS client, service, types
│   └── agent/
│       ├── agent.schemas.ts          # 7 blockers, session state & request/response schemas
│       ├── intervention.policy.ts    # Deterministic interventions & first-action guardrails
│       ├── session.state-machine.ts  # Lifecycle transitions & validation
│       ├── session.store.ts          # In-memory store (DB deferred)
│       └── agent.service.ts          # Understand, fallback, clarify, correct, progress, park/resume
├── routes/
│   ├── health.routes.ts
│   ├── diagnostics.routes.ts
│   ├── agent.routes.ts               # POST /api/agent/understand
│   ├── speech.routes.ts              # POST /api/speech/{transcribe,understand,synthesize}
│   └── sessions.routes.ts            # /api/sessions lifecycle + /:id/speak
├── middleware/
│   ├── validate.ts
│   └── errorHandler.ts
├── utils/logger.ts                   # Secret-redacting JSON logger (no audio/text/key leaks)
├── app.ts
└── server.ts
```

## Key Architectural Principles

- **Separate protocol clients:** `sarvam`, `saaras`, and `bulbul` keep their distinct REST/multipart/JSON contracts independent while sharing `SarvamError`, HTTP error classification, and safe logging.
- **Deterministic policy over LLM output:** `sarvam-105b` interprets; TypeScript code enforces blocker categories, intervention selection, clarification caps, first-action quality, and state transitions.
- **On-demand TTS:** Bulbul is called only when requested (`/api/speech/synthesize` or `/api/sessions/:id/speak`), conserving credits.
