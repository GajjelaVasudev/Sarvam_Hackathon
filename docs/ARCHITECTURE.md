# Architecture

> **Status:** Proposal only. No application code, database, or external API integrations have been implemented yet.

## Implemented vs. Proposed

| Layer / Component | Status | Notes |
| --- | --- | --- |
| Repository structure & starter docs | **Implemented** | Folder layout, tracking files, `.gitignore`, `.env.example`, `LICENSE` |
| Backend service (`apps/backend/`) | **Proposed** | Node.js, Express, TypeScript |
| Mobile client (`apps/mobile/`) | **Proposed** | Flutter and Dart (implementation will come later) |
| AI layer | **Proposed** | Sarvam AI APIs (see `SARVAM_AI_USAGE.md`) |
| Validation | **Proposed** | Zod |
| Database | **Unresolved** | To be decided before implementation |
| External integrations | **Proposed** | Gmail API and Google Calendar API via OAuth (see `INTEGRATIONS.md`) |

## Proposed High-Level Architecture

```text
Flutter Mobile App (apps/mobile)
        │
        ▼  HTTPS / JSON (planned)
Node.js + Express + TypeScript Backend (apps/backend)
  ├── Request & payload validation (Zod)
  ├── Agent orchestration (6-step workflow)
  ├── Sarvam AI adapter
  ├── Google Workspace adapter (Gmail API, Google Calendar API)
  └── Persistence layer (Database TBD)
```

## Key Architectural Principles

- **Backend-owned orchestration:** API keys, OAuth tokens, validation, and external tool calls live on the backend, never in the mobile client.
- **Schema validation at boundaries:** Use Zod to validate incoming requests, structured AI outputs, and integration payloads.
- **Explicit approval for external actions:** Any action that modifies external state (Gmail or Google Calendar) must require explicit user confirmation before execution.
- **Clear separation of concerns:** Keep agent logic, Sarvam AI integration, Google integrations, and persistence decoupled so components can be evaluated and swapped independently.

## Deferred Decisions

- Database selection and schema design.
- Authentication/session strategy between mobile app and backend.
- Deployment environment and hosting setup.
- Detailed API endpoint definitions.
