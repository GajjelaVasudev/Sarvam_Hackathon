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
