# Decisions Log

## Confirmed Decisions

| ID | Decision | Rationale / Notes | Status |
| --- | --- | --- | --- |
| D-001 | Target product direction: AI-powered Procrastination Execution Companion for students | Follows the agreed 6-step workflow: capture intention, understand blocker, select intervention, assist execution, verify progress, preserve restart point | Accepted |
| D-002 | Backend stack: Node.js, Express, TypeScript | Agreed starting stack for the backend service in `apps/backend/` | Accepted |
| D-003 | Mobile stack: Flutter and Dart | Agreed client stack in `apps/mobile/`; implementation deferred until later | Accepted |
| D-004 | Validation library: Zod | Used for validating API payloads and structured outputs | Accepted |
| D-005 | Mandatory integrations: Sarvam AI, Gmail API, Google Calendar API | Required hackathon integrations; Sarvam AI used wherever it provides genuine value | Accepted |
| D-006 | Explicit user approval before external actions | Required before any state-changing Gmail or Google Calendar operation | Accepted |
| D-007 | Repository layout with `apps/`, `docs/`, `design/stitch/`, and `scripts/` | Keeps backend, mobile, documentation, design assets, and helper scripts cleanly separated | Accepted |
| D-008 | Three Sarvam AI products for core experience: `sarvam-105b`, `saaras:v4`, `bulbul:v3` | Drives `SPEAK → UNDERSTAND → ACT` cohesively while qualifying for the 3-product hackathon objective | Accepted |
| D-009 | Deterministic intervention policy & state machine in backend code | LLM interprets intention/blocker; TypeScript enforces intervention selection, clarification cap (max 1), first-action guardrails, and state transitions | Accepted |
| D-010 | Blocker categories: `OVERWHELM`, `UNCERTAINTY`, `FEAR_PERFECTIONISM`, `BOREDOM`, `LOW_ENERGY`, `DISTRACTION`, `OTHER` | Allows uncertain classification (`OTHER`) rather than forcing a wrong blocker; user corrections preserved | Accepted |
| D-011 | `reasoning_effort: "none"` for `sarvam-105b` structured extraction and diagnostics | Prevents reasoning tokens from exhausting `max_tokens` and returning `content: null` | Accepted |
| D-012 | In-memory session store (`InMemorySessionStore`) for Phase 2 | Unblocked Phase 2 testing; superseded in Phase 3 by `SqliteSessionStore` (retained only for unit tests) | Superseded by D-013 |
| D-013 | SQLite MVP via Node 22 built-in `node:sqlite` behind `SessionRepository` | Zero native compilation on Windows, WAL mode, versioned `schema_migrations`, clean swap path to PostgreSQL later | Accepted |
| D-014 | Gmail OAuth 2.0 with AES-256-GCM encrypted tokens & minimum scopes (`gmail.readonly`, `gmail.compose`) | Keeps credentials server-side, single-use CSRF `state`, explicit send approval gate, post-send `SENT` label verification | Accepted |

## Unresolved Decisions

| ID | Question | Options / Notes | Status |
| --- | --- | --- | --- |
| U-001 | Database selection | Resolved for MVP: SQLite (`node:sqlite`, WAL mode, `SessionRepository` abstraction) — see D-013; PostgreSQL remains a post-MVP option | **Resolved** |
| U-002 | Sarvam AI model selection | Evaluate available models, STT, and optional TTS once API access/docs are confirmed | **Unresolved** |
| U-003 | Optional Text-to-Speech (TTS) | Include only if it provides genuine value to the core workflow | **Unresolved** |
| U-004 | Exact Google OAuth scopes | Resolved for Gmail (`openid`, `email`, `gmail.readonly`, `gmail.compose`); Google Calendar scopes pending Phase 5 | **Partially Resolved** |
| U-005 | Detailed agent specification & state model | Finalize schemas, prompts, tool contracts, and verification criteria in `docs/AGENT_SPEC.md` | **Unresolved** |
| U-006 | User authentication & session handling | Define how the mobile client authenticates with the backend | **Unresolved** |
| U-007 | Deployment / hosting environment | To be decided prior to demo preparation | **Unresolved** |
| U-008 | Final project name | *Procrastination Execution Companion* is currently a placeholder | **Unresolved** |
