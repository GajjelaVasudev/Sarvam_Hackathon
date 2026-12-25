# Integrations

> **Status:** Sarvam AI products (105B, Saaras, Bulbul) are implemented in `apps/backend/` (see `docs/SARVAM_AI_USAGE.md`). Gmail API and Google Calendar API remain planned for later phases.

## Planned External Integrations

1. **Gmail API**
   - Supports task execution and verification workflows where email context or actions genuinely help the student make progress (e.g., reading relevant context, drafting, or sending with approval).
2. **Google Calendar API**
   - Supports task execution and scheduling workflows where calendar context or events genuinely help the student act on a task and protect time to continue.

Exact endpoints, read/write capabilities, and minimum required OAuth scopes will be finalized before implementation.

## OAuth Requirements

- Use Google OAuth 2.0 to obtain user-authorized access.
- Request only the minimum scopes needed for the agreed features.
- Store credentials (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URL`) in environment variables—never commit secrets or tokens to Git.
- Keep token exchange, storage, and refresh logic on the backend.
- Support clean handling for revoked, expired, or denied permissions.

## Explicit Approval Policy

- **Read vs. Write separation:** Read-only context lookups must follow granted OAuth scopes.
- **Approval gate before actions:** Any state-changing action (such as sending an email, modifying/deleting data, or creating/updating/deleting a calendar event) must be shown to the user clearly and require **explicit user approval** before execution.
- Never silently execute external side effects on the user's behalf.

## Verification Requirements

- After an approved external action executes, verify the API response and record the outcome (e.g., returned resource ID or error status).
- Surface clear confirmation or failure feedback to the user.
- Use verified outcomes—not merely attempted tool calls—when updating task progress and restart points.
