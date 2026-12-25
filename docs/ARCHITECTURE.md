# Architecture

> **Status:** Phase 1 backend foundation implemented in `apps/backend/`. Mobile app, database, Gmail, Google Calendar, and full agent orchestration remain proposed for later phases.

## Implemented vs. Proposed

| Layer / Component | Status | Notes |
| --- | --- | --- |
| Repository structure & starter docs | **Implemented** | Folder layout, tracking files, `.gitignore`, `.env.example`, `LICENSE` |
| Backend foundation (`apps/backend/`) | **Implemented** | Node.js, Express, TypeScript, Zod, dotenv, Helmet, CORS, centralized error handling |
| Sarvam AI client & service | **Implemented** | `SarvamClient` + `SarvamService` targeting `POST https://api.sarvam.ai/v2/chat/completions` (`sarvam-105b`); live key verification pending |
| `GET /health` & `GET /api/diagnostics/sarvam` | **Implemented** | Health endpoint and separate sanitized Sarvam connectivity diagnostic |
| `POST /api/agent/understand` | **Implemented** | Zod-validated request & model output returning structured task/blocker analysis |
| Automated tests (mocked) | **Implemented** | Node test runner (`node:test`) + `tsx` covering client errors and API endpoints without consuming credits |
| Mobile client (`apps/mobile/`) | **Proposed** | Flutter and Dart (later phase) |
| Database | **Unresolved** | To be decided before persistence phase |
| External integrations | **Proposed** | Gmail API and Google Calendar API via OAuth (later phases; see `INTEGRATIONS.md`) |

## Current Backend Structure (`apps/backend/`)

```text
apps/backend/
├── src/
│   ├── config/env.ts                    # Zod-validated environment configuration
│   ├── modules/
│   │   ├── sarvam/
│   │   │   ├── sarvam.types.ts          # Request/response/client interfaces
│   │   │   ├── sarvam.errors.ts         # Classified SarvamError & HTTP mapping
│   │   │   ├── sarvam.client.ts         # Reusable HTTP client (timeout, retries, safe logging)
│   │   │   └── sarvam.service.ts        # Service wrapper + minimal connectivity check
│   │   └── agent/
│   │       ├── agent.schemas.ts         # Blocker enum, request/response Zod & JSON schemas
│   │       └── agent.service.ts         # understandIntention() using SarvamService
│   ├── routes/
│   │   ├── health.routes.ts             # GET /health
│   │   ├── diagnostics.routes.ts        # GET /api/diagnostics/sarvam
│   │   └── agent.routes.ts              # POST /api/agent/understand
│   ├── middleware/
│   │   ├── validate.ts                  # Zod request-body validator
│   │   └── errorHandler.ts              # 404 & centralized error handler
│   ├── utils/logger.ts                  # Structured JSON logger with secret redaction
│   ├── app.ts                           # Express app factory (testable with injected services)
│   └── server.ts                        # HTTP server bootstrap & graceful shutdown
├── scripts/smoke-sarvam.ts              # Opt-in live Sarvam smoke test
└── tests/                               # Mocked client & endpoint tests
```

## Key Architectural Principles

- **Backend-owned orchestration:** API keys, OAuth tokens, validation, and external tool calls live on the backend, never in the mobile client.
- **Schema validation at boundaries:** Zod validates environment config, incoming requests, and raw LLM outputs before returning responses.
- **Never trust raw LLM output:** JSON parsing and strict Zod schema validation run on every Sarvam response; confidence is never fabricated.
- **Explicit approval for external actions:** Any future Gmail or Google Calendar write action will require explicit user confirmation.
- **Clear separation of concerns:** Sarvam client, agent service, routes, and middleware are decoupled for testability and swapability.

## Deferred Decisions

- Database selection and schema design.
- Authentication/session strategy between mobile app and backend.
- Deployment environment and hosting setup.
- Full multi-step agent orchestrator and restart memory.
