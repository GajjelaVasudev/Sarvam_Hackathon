import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  type BlockerCategory,
  type BlockerCorrectionRecord,
  type ExecutionSession,
  type InterventionPlan,
  type ProgressEntry,
  type SessionState,
} from '../modules/agent/agent.schemas.js';
import { assertTransition } from '../modules/agent/session.state-machine.js';
import {
  ConcurrentModificationError,
  SessionNotFoundError,
  type AddProgressResult,
  type CreateSessionInput,
  type SessionRepository,
} from '../modules/agent/session.store.js';
import { openDatabase } from './database.js';

interface SessionRow {
  id: string;
  state: SessionState;
  original_intention: string;
  source: 'text' | 'voice';
  detected_language_code: string | null;
  task: string | null;
  blocker: BlockerCategory | null;
  confidence: number | null;
  reason: string | null;
  clarification_needed: number;
  clarification_question: string | null;
  clarification_asked_count: number;
  intervention_json: string | null;
  first_action: string | null;
  next_action: string | null;
  park_reason: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

interface CorrectionRow {
  from_blocker: BlockerCategory;
  to_blocker: BlockerCategory;
  note: string | null;
  corrected_at: string;
}

interface ProgressRow {
  summary: string;
  recorded_at: string;
}

export class SqliteSessionStore implements SessionRepository {
  public readonly db: DatabaseSync;

  constructor(dbPath: string) {
    this.db = openDatabase(dbPath);
  }

  create(params: CreateSessionInput): ExecutionSession {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO sessions (
          id, state, original_intention, source, detected_language_code,
          clarification_needed, clarification_asked_count, version, created_at, updated_at
        ) VALUES (?, 'CAPTURED', ?, ?, ?, 0, 0, 1, ?, ?)`,
      )
      .run(id, params.originalIntention, params.source, params.detectedLanguageCode ?? null, now, now);

    return this.require(id);
  }

  get(id: string): ExecutionSession | null {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(id) as unknown as SessionRow | undefined;

    if (!row) return null;
    return this.hydrate(row);
  }

  list(): ExecutionSession[] {
    const rows = this.db
      .prepare('SELECT * FROM sessions ORDER BY updated_at DESC, rowid DESC')
      .all() as unknown as SessionRow[];

    return rows.map((row) => this.hydrate(row));
  }

  require(id: string): ExecutionSession {
    const session = this.get(id);
    if (!session) {
      throw new SessionNotFoundError(id);
    }
    return session;
  }

  transition(id: string, to: SessionState, expectedVersion?: number): ExecutionSession {
    return this.inTransaction(() => {
      const current = this.getRowOrThrow(id);
      if (expectedVersion !== undefined && current.version !== expectedVersion) {
        throw new ConcurrentModificationError(id, expectedVersion, current.version);
      }
      assertTransition(current.state, to);

      const now = new Date().toISOString();
      const result = this.db
        .prepare(
          'UPDATE sessions SET state = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?',
        )
        .run(to, now, id, current.version);

      if (Number(result.changes) === 0) {
        const latest = this.getRowOrThrow(id);
        throw new ConcurrentModificationError(id, current.version, latest.version);
      }

      return this.require(id);
    });
  }

  update(
    id: string,
    patch: Partial<Omit<ExecutionSession, 'id' | 'createdAt' | 'version'>>,
    expectedVersion?: number,
  ): ExecutionSession {
    return this.inTransaction(() => {
      const current = this.getRowOrThrow(id);
      if (expectedVersion !== undefined && current.version !== expectedVersion) {
        throw new ConcurrentModificationError(id, expectedVersion, current.version);
      }

      const now = new Date().toISOString();
      const nextState = patch.state ?? current.state;
      const nextTask = patch.task !== undefined ? patch.task : current.task;
      const nextBlocker = patch.blocker !== undefined ? patch.blocker : current.blocker;
      const nextConfidence =
        patch.confidence !== undefined ? patch.confidence : current.confidence;
      const nextReason = patch.reason !== undefined ? patch.reason : current.reason;
      const nextClarificationNeeded =
        patch.clarificationNeeded !== undefined
          ? patch.clarificationNeeded
            ? 1
            : 0
          : current.clarification_needed;
      const nextClarificationQuestion =
        patch.clarificationQuestion !== undefined
          ? patch.clarificationQuestion
          : current.clarification_question;
      const nextClarificationAskedCount =
        patch.clarificationAskedCount !== undefined
          ? patch.clarificationAskedCount
          : current.clarification_asked_count;
      const nextInterventionJson =
        patch.intervention !== undefined
          ? patch.intervention
            ? JSON.stringify(patch.intervention)
            : null
          : current.intervention_json;
      const nextFirstAction =
        patch.firstAction !== undefined ? patch.firstAction : current.first_action;
      const nextNextAction =
        patch.nextAction !== undefined ? patch.nextAction : current.next_action;
      const nextParkReason =
        patch.parkReason !== undefined ? patch.parkReason : current.park_reason;

      const result = this.db
        .prepare(
          `UPDATE sessions SET
            state = ?,
            task = ?,
            blocker = ?,
            confidence = ?,
            reason = ?,
            clarification_needed = ?,
            clarification_question = ?,
            clarification_asked_count = ?,
            intervention_json = ?,
            first_action = ?,
            next_action = ?,
            park_reason = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ? AND version = ?`,
        )
        .run(
          nextState,
          nextTask,
          nextBlocker,
          nextConfidence,
          nextReason,
          nextClarificationNeeded,
          nextClarificationQuestion,
          nextClarificationAskedCount,
          nextInterventionJson,
          nextFirstAction,
          nextNextAction,
          nextParkReason,
          now,
          id,
          current.version,
        );

      if (Number(result.changes) === 0) {
        const latest = this.getRowOrThrow(id);
        throw new ConcurrentModificationError(id, current.version, latest.version);
      }

      return this.require(id);
    });
  }

  addProgress(id: string, entry: ProgressEntry, idempotencyKey?: string): AddProgressResult {
    return this.inTransaction(() => {
      const current = this.getRowOrThrow(id);

      if (idempotencyKey) {
        const existingKey = this.db
          .prepare('SELECT id FROM session_progress WHERE session_id = ? AND idempotency_key = ?')
          .get(id, idempotencyKey) as unknown as { id: number } | undefined;

        if (existingKey) {
          return { session: this.require(id), duplicate: true };
        }
      } else {
        const lastRow = this.db
          .prepare('SELECT summary FROM session_progress WHERE session_id = ? ORDER BY id DESC LIMIT 1')
          .get(id) as unknown as { summary: string } | undefined;

        if (
          lastRow &&
          lastRow.summary.trim().toLowerCase() === entry.summary.trim().toLowerCase()
        ) {
          return { session: this.require(id), duplicate: true };
        }
      }

      this.db
        .prepare(
          'INSERT INTO session_progress (session_id, summary, idempotency_key, recorded_at) VALUES (?, ?, ?, ?)',
        )
        .run(id, entry.summary, idempotencyKey ?? null, entry.recordedAt);

      this.db
        .prepare('UPDATE sessions SET version = version + 1, updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), current.id);

      return { session: this.require(id), duplicate: false };
    });
  }

  recordBlockerCorrection(
    id: string,
    fromBlocker: BlockerCategory,
    toBlocker: BlockerCategory,
    note: string | null,
  ): ExecutionSession {
    return this.inTransaction(() => {
      this.getRowOrThrow(id);
      const now = new Date().toISOString();

      this.db
        .prepare(
          'INSERT INTO session_blocker_corrections (session_id, from_blocker, to_blocker, note, corrected_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(id, fromBlocker, toBlocker, note, now);

      this.db
        .prepare(
          'UPDATE sessions SET blocker = ?, version = version + 1, updated_at = ? WHERE id = ?',
        )
        .run(toBlocker, now, id);

      return this.require(id);
    });
  }

  close(): void {
    this.db.close();
  }

  private getRowOrThrow(id: string): SessionRow {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(id) as unknown as SessionRow | undefined;

    if (!row) {
      throw new SessionNotFoundError(id);
    }
    return row;
  }

  private hydrate(row: SessionRow): ExecutionSession {
    const correctionRows = this.db
      .prepare(
        'SELECT from_blocker, to_blocker, note, corrected_at FROM session_blocker_corrections WHERE session_id = ? ORDER BY id ASC',
      )
      .all(row.id) as unknown as CorrectionRow[];

    const progressRows = this.db
      .prepare(
        'SELECT summary, recorded_at FROM session_progress WHERE session_id = ? ORDER BY id ASC',
      )
      .all(row.id) as unknown as ProgressRow[];

    const blockerCorrections: BlockerCorrectionRecord[] = correctionRows.map((c) => ({
      fromBlocker: c.from_blocker,
      toBlocker: c.to_blocker,
      note: c.note,
      correctedAt: c.corrected_at,
    }));

    const completedWork: ProgressEntry[] = progressRows.map((p) => ({
      summary: p.summary,
      recordedAt: p.recorded_at,
    }));

    let intervention: InterventionPlan | null = null;
    if (row.intervention_json) {
      intervention = JSON.parse(row.intervention_json) as InterventionPlan;
    }

    return {
      id: row.id,
      state: row.state,
      originalIntention: row.original_intention,
      source: row.source,
      detectedLanguageCode: row.detected_language_code,
      task: row.task,
      blocker: row.blocker,
      confidence: row.confidence,
      reason: row.reason,
      clarificationNeeded: Boolean(row.clarification_needed),
      clarificationQuestion: row.clarification_question,
      clarificationAskedCount: row.clarification_asked_count,
      blockerCorrections,
      intervention,
      firstAction: row.first_action,
      completedWork,
      nextAction: row.next_action,
      parkReason: row.park_reason,
      version: row.version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private inTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
