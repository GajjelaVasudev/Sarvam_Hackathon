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

## Unresolved Decisions

| ID | Question | Options / Notes | Status |
| --- | --- | --- | --- |
| U-001 | Database selection | To be decided before backend persistence implementation | **Unresolved** |
| U-002 | Sarvam AI model selection | Evaluate available models, STT, and optional TTS once API access/docs are confirmed | **Unresolved** |
| U-003 | Optional Text-to-Speech (TTS) | Include only if it provides genuine value to the core workflow | **Unresolved** |
| U-004 | Exact Google OAuth scopes | Determine minimum required scopes for Gmail and Google Calendar workflows | **Unresolved** |
| U-005 | Detailed agent specification & state model | Finalize schemas, prompts, tool contracts, and verification criteria in `docs/AGENT_SPEC.md` | **Unresolved** |
| U-006 | User authentication & session handling | Define how the mobile client authenticates with the backend | **Unresolved** |
| U-007 | Deployment / hosting environment | To be decided prior to demo preparation | **Unresolved** |
| U-008 | Final project name | *Procrastination Execution Companion* is currently a placeholder | **Unresolved** |
