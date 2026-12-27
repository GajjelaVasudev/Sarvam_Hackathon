import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_sessions',
    sql: `
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        original_intention TEXT NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('text', 'voice')),
        detected_language_code TEXT,
        task TEXT,
        blocker TEXT,
        confidence REAL,
        reason TEXT,
        clarification_needed INTEGER NOT NULL DEFAULT 0,
        clarification_question TEXT,
        clarification_asked_count INTEGER NOT NULL DEFAULT 0,
        intervention_json TEXT,
        first_action TEXT,
        next_action TEXT,
        park_reason TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_state ON sessions(state);

      CREATE TABLE IF NOT EXISTS session_blocker_corrections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        from_blocker TEXT NOT NULL,
        to_blocker TEXT NOT NULL,
        note TEXT,
        corrected_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_blocker_corrections_session
        ON session_blocker_corrections(session_id, id);

      CREATE TABLE IF NOT EXISTS session_progress (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        idempotency_key TEXT,
        recorded_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_session_progress_session
        ON session_progress(session_id, id);

      CREATE UNIQUE INDEX IF NOT EXISTS idx_session_progress_idempotency
        ON session_progress(session_id, idempotency_key)
        WHERE idempotency_key IS NOT NULL;
    `,
  },
  {
    version: 2,
    name: '002_gmail_integration',
    sql: `
      CREATE TABLE IF NOT EXISTS oauth_states (
        state TEXT PRIMARY KEY,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS google_connections (
        id TEXT PRIMARY KEY,
        email TEXT,
        scopes_json TEXT NOT NULL,
        access_token_enc TEXT NOT NULL,
        refresh_token_enc TEXT,
        expires_at TEXT,
        status TEXT NOT NULL CHECK (status IN ('connected', 'revoked', 'error')),
        connected_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gmail_drafts (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        gmail_draft_id TEXT NOT NULL,
        gmail_message_id TEXT,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        body_preview TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('DRAFT', 'APPROVED', 'SENT', 'FAILED')),
        approved_at TEXT,
        sent_at TEXT,
        sent_message_id TEXT,
        send_idempotency_key TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_gmail_drafts_session
        ON gmail_drafts(session_id);
      CREATE INDEX IF NOT EXISTS idx_gmail_drafts_status
        ON gmail_drafts(status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_gmail_drafts_idempotency
        ON gmail_drafts(send_idempotency_key)
        WHERE send_idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS action_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_type TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT,
        session_id TEXT,
        status TEXT NOT NULL,
        details_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_log_created_at
        ON action_audit_log(created_at DESC);
    `,
  },
  {
    version: 3,
    name: '003_gmail_send_hardening',
    sql: `
      CREATE TABLE gmail_drafts_v3 (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL DEFAULT 'default',
        session_id TEXT,
        gmail_draft_id TEXT NOT NULL,
        gmail_message_id TEXT,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        body_preview TEXT NOT NULL,
        content_hash TEXT,
        approved_content_hash TEXT,
        status TEXT NOT NULL CHECK (status IN ('DRAFT', 'APPROVED', 'SENDING', 'SENT', 'FAILED', 'SEND_UNKNOWN')),
        approved_at TEXT,
        send_attempt_id TEXT,
        send_started_at TEXT,
        sent_at TEXT,
        sent_message_id TEXT,
        send_idempotency_key TEXT,
        last_error_code TEXT,
        last_error_message TEXT,
        reconciled_at TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL
      );

      INSERT INTO gmail_drafts_v3 (
        id, account_id, session_id, gmail_draft_id, gmail_message_id,
        recipient, subject, body_preview, status, approved_at,
        sent_at, sent_message_id, send_idempotency_key, created_at, updated_at
      )
      SELECT
        id, 'default', session_id, gmail_draft_id, gmail_message_id,
        recipient, subject, body_preview, status, approved_at,
        sent_at, sent_message_id, send_idempotency_key, created_at, updated_at
      FROM gmail_drafts;

      DROP TABLE gmail_drafts;
      ALTER TABLE gmail_drafts_v3 RENAME TO gmail_drafts;

      CREATE INDEX IF NOT EXISTS idx_gmail_drafts_session
        ON gmail_drafts(session_id);
      CREATE INDEX IF NOT EXISTS idx_gmail_drafts_status
        ON gmail_drafts(status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_gmail_drafts_account_idempotency
        ON gmail_drafts(account_id, send_idempotency_key)
        WHERE send_idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS gmail_send_attempts (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL,
        account_id TEXT NOT NULL DEFAULT 'default',
        idempotency_key TEXT,
        status TEXT NOT NULL CHECK (status IN ('STARTED', 'SUCCEEDED', 'FAILED', 'UNKNOWN')),
        started_at TEXT NOT NULL,
        finished_at TEXT,
        gmail_message_id TEXT,
        error_code TEXT,
        error_message TEXT,
        FOREIGN KEY (draft_id) REFERENCES gmail_drafts(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_gmail_send_attempts_draft
        ON gmail_send_attempts(draft_id, started_at DESC);
    `,
  },
  {
    version: 4,
    name: '004_google_calendar_oauth',
    sql: `
      CREATE TABLE IF NOT EXISTS calendar_oauth_states (
        state TEXT PRIMARY KEY,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS calendar_connections (
        id TEXT PRIMARY KEY,
        email TEXT,
        scopes_json TEXT NOT NULL,
        access_token_enc TEXT NOT NULL,
        refresh_token_enc TEXT,
        expires_at TEXT,
        status TEXT NOT NULL CHECK (status IN ('connected', 'revoked', 'error')),
        connected_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 5,
    name: '005_tasks',
    sql: `
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        title TEXT NOT NULL,
        description TEXT,
        estimated_minutes INTEGER,
        priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
        due_at TEXT,
        status TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'PARKED', 'DONE')),
        next_action TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_due_at ON tasks(due_at);
    `,
  },
  {
    version: 6,
    name: '006_task_confirm_idempotency',
    sql: `
      ALTER TABLE tasks ADD COLUMN confirm_idempotency_key TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_confirm_idempotency
        ON tasks(confirm_idempotency_key)
        WHERE confirm_idempotency_key IS NOT NULL;
    `,
  },
  {
    version: 7,
    name: '007_task_blocker_and_rec_history',
    sql: `
      ALTER TABLE tasks ADD COLUMN blocker TEXT;

      CREATE TABLE IF NOT EXISTS recommendation_history (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        recommended_at TEXT NOT NULL,
        outcome TEXT NOT NULL DEFAULT 'PENDING' CHECK (outcome IN ('PENDING', 'STARTED', 'DISMISSED', 'IGNORED')),
        idempotency_key TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_rec_history_recommended_at
        ON recommendation_history(recommended_at DESC);
      CREATE INDEX IF NOT EXISTS idx_rec_history_task_id
        ON recommendation_history(task_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_rec_history_idempotency
        ON recommendation_history(idempotency_key)
        WHERE idempotency_key IS NOT NULL;
    `,
  },
  {
    version: 8,
    name: '008_focus_session_engine',
    sql: `
      ALTER TABLE sessions ADD COLUMN task_id TEXT;
      ALTER TABLE sessions ADD COLUMN recommendation_history_id TEXT;
      ALTER TABLE sessions ADD COLUMN planned_minutes INTEGER;
      ALTER TABLE sessions ADD COLUMN focus_status TEXT CHECK (focus_status IN ('ACTIVE', 'PAUSED', 'COMPLETED', 'INTERRUPTED'));
      ALTER TABLE sessions ADD COLUMN started_at TEXT;
      ALTER TABLE sessions ADD COLUMN last_resumed_at TEXT;
      ALTER TABLE sessions ADD COLUMN paused_at TEXT;
      ALTER TABLE sessions ADD COLUMN interrupted_at TEXT;
      ALTER TABLE sessions ADD COLUMN completed_at TEXT;
      ALTER TABLE sessions ADD COLUMN active_seconds INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN remaining_work TEXT;
      ALTER TABLE sessions ADD COLUMN interrupt_reason TEXT;

      CREATE INDEX IF NOT EXISTS idx_sessions_task_id ON sessions(task_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_focus_status ON sessions(focus_status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_single_active_focus
        ON sessions((1))
        WHERE focus_status = 'ACTIVE';

      ALTER TABLE session_progress ADD COLUMN remaining_work TEXT;
      ALTER TABLE session_progress ADD COLUMN next_action TEXT;
      ALTER TABLE session_progress ADD COLUMN notes TEXT;
    `,
  },
  {
    version: 9,
    name: '009_task_steps',
    sql: `
      CREATE TABLE IF NOT EXISTS task_steps (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        title TEXT NOT NULL,
        position INTEGER NOT NULL,
        is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_task_steps_task_position
        ON task_steps(task_id, position ASC);
    `,
  },
  {
    version: 10,
    name: '010_task_step_progression',
    sql: `
      ALTER TABLE task_steps ADD COLUMN status TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE', 'PARKED'));
      ALTER TABLE task_steps ADD COLUMN action_description TEXT;
      ALTER TABLE task_steps ADD COLUMN expected_outcome TEXT;
      ALTER TABLE task_steps ADD COLUMN suggested_minutes INTEGER;
      ALTER TABLE task_steps ADD COLUMN reason TEXT;
      ALTER TABLE task_steps ADD COLUMN source_session_id TEXT;
      ALTER TABLE task_steps ADD COLUMN generation_idempotency_key TEXT;

      UPDATE task_steps SET status = 'DONE' WHERE is_completed = 1;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_task_steps_generation_key
        ON task_steps(generation_idempotency_key)
        WHERE generation_idempotency_key IS NOT NULL;

      ALTER TABLE sessions ADD COLUMN step_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_sessions_step_id ON sessions(step_id);
    `,
  },
  {
    version: 11,
    name: '011_stuck_interventions',
    sql: `
      CREATE TABLE IF NOT EXISTS stuck_interventions (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        task_id TEXT,
        step_id TEXT,
        user_explanation TEXT,
        detected_blocker TEXT NOT NULL,
        corrected_blocker TEXT,
        strategy TEXT NOT NULL,
        suggested_action TEXT NOT NULL,
        expected_minutes INTEGER NOT NULL DEFAULT 5,
        clarification_question TEXT,
        source TEXT NOT NULL DEFAULT 'deterministic',
        tried INTEGER,
        helped INTEGER,
        outcome_notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
        FOREIGN KEY (step_id) REFERENCES task_steps(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_stuck_interventions_session
        ON stuck_interventions(session_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_stuck_interventions_blocker
        ON stuck_interventions(detected_blocker, helped);
    `,
  },
];

export function openDatabase(dbPath: string): DatabaseSync {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const db = new DatabaseSync(resolved);
    configureDatabase(db);
    runMigrations(db);
    return db;
  }

  const db = new DatabaseSync(':memory:');
  configureDatabase(db);
  runMigrations(db);
  return db;
}

function configureDatabase(db: DatabaseSync): void {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  try {
    db.exec('PRAGMA journal_mode = WAL;');
  } catch {
    // WAL mode may be unavailable for :memory: or read-only filesystems
  }
}

export function runMigrations(db: DatabaseSync): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((row) => row.version));

  let appliedCount = 0;
  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(migration.sql);
      insertMigration.run(migration.version, migration.name, new Date().toISOString());
      db.exec('COMMIT;');
      appliedCount++;
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  return appliedCount;
}
