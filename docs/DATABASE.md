# Database Design (SQLite)

Database engine: Node.js built-in `node:sqlite` (`DatabaseSync`), WAL mode enabled when file-backed, foreign keys enforced (`PRAGMA foreign_keys = ON;`). Default path: `./data/companion.sqlite`.

## Migrations (`apps/backend/src/db/database.ts`)

| Version | Name | Summary |
| --- | --- | --- |
| 1 | `001_initial_sessions` | `sessions`, `session_progress` |
| 2 | `002_gmail_oauth_and_drafts` | `gmail_oauth_states`, `gmail_connections`, `gmail_drafts`, `gmail_audit_log` |
| 3 | `003_gmail_send_hardening` | `gmail_send_attempts`, atomic claim & `SEND_UNKNOWN` recovery |
| 4 | `004_google_calendar_oauth` | Isolated `calendar_oauth_states`, `calendar_connections` |
| 5 | `005_tasks` | `tasks` table with lifecycle status constraint |
| 6 | `006_task_confirm_idempotency` | Unique partial index on `tasks.confirm_idempotency_key` |
| 7 | `007_task_blocker_and_rec_history` | `tasks.blocker`, `recommendation_history` |
| 8 | `008_focus_session_engine` | Focus lifecycle columns on `sessions` + single-active-focus unique index |
| 9 | `009_task_steps` | Ordered `task_steps` table |
| 10 | `010_task_step_progression` | Step `status`, `action_description`, `expected_outcome`, `suggested_minutes`, `reason`, `source_session_id`, `generation_idempotency_key`, `sessions.step_id` |
| 11 | `011_stuck_interventions` | `stuck_interventions` table with `detected_blocker`, `corrected_blocker`, `strategy`, `tried`, `helped`, `outcome_notes` |

## Entity Relationship Diagram

```mermaid
erDiagram
  TASKS ||--o{ TASK_STEPS : "has ordered"
  TASKS ||--o{ SESSIONS : "executed across"
  TASKS ||--o{ RECOMMENDATION_HISTORY : "ranked in"
  TASK_STEPS ||--o{ SESSIONS : "linked via step_id"
  SESSIONS ||--o{ SESSION_PROGRESS : "records"
  SESSIONS ||--o{ STUCK_INTERVENTIONS : "logs"
  TASKS ||--o{ STUCK_INTERVENTIONS : "contextualizes"
  TASK_STEPS ||--o{ STUCK_INTERVENTIONS : "targets"
```

## Key Data Integrity Guarantees
- **Single active focus session:** Unique partial index `idx_sessions_single_active_focus` prevents two concurrent `ACTIVE` sessions.
- **No duplicate AI-generated steps:** Unique partial index `idx_task_steps_generation_key` deduplicates `NextStepService` retries.
- **No duplicate task confirmations:** Unique partial index `idx_tasks_confirm_idempotency` deduplicates `POST /api/tasks/confirm`.
- **Safe cascade/set-null behavior:** Deleting a task cascades to `task_steps`, while `recommendation_history` and `stuck_interventions` preserve historical references with `ON DELETE SET NULL`.
