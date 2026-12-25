import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type RecommendationOutcome = 'PENDING' | 'STARTED' | 'DISMISSED' | 'IGNORED';

export interface RecommendationHistoryRecord {
  id: string;
  taskId: string | null;
  recommendedAt: string;
  outcome: RecommendationOutcome;
  idempotencyKey: string | null;
  updatedAt: string;
}

interface HistoryRow {
  id: string;
  task_id: string | null;
  recommended_at: string;
  outcome: RecommendationOutcome;
  idempotency_key: string | null;
  updated_at: string;
}

export class RecommendationHistoryNotFoundError extends Error {
  constructor(id: string) {
    super(`Recommendation history entry not found: ${id}`);
    this.name = 'RecommendationHistoryNotFoundError';
  }
}

export class RecommendationHistoryStore {
  constructor(private readonly db: DatabaseSync) {}

  record(
    taskId: string,
    idempotencyKey?: string,
  ): { entry: RecommendationHistoryRecord; duplicate: boolean } {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (idempotencyKey) {
        const existing = this.db
          .prepare('SELECT * FROM recommendation_history WHERE idempotency_key = ?')
          .get(idempotencyKey) as unknown as HistoryRow | undefined;
        if (existing) {
          this.db.exec('COMMIT;');
          return { entry: this.mapRow(existing), duplicate: true };
        }
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO recommendation_history (
            id, task_id, recommended_at, outcome, idempotency_key, updated_at
          ) VALUES (?, ?, ?, 'PENDING', ?, ?)`,
        )
        .run(id, taskId, now, idempotencyKey ?? null, now);

      const created = this.db
        .prepare('SELECT * FROM recommendation_history WHERE id = ?')
        .get(id) as unknown as HistoryRow;

      this.db.exec('COMMIT;');
      return { entry: this.mapRow(created), duplicate: false };
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  updateOutcome(
    id: string,
    outcome: Exclude<RecommendationOutcome, 'PENDING'>,
  ): RecommendationHistoryRecord {
    const existing = this.get(id);
    if (!existing) {
      throw new RecommendationHistoryNotFoundError(id);
    }

    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE recommendation_history SET outcome = ?, updated_at = ? WHERE id = ?')
      .run(outcome, now, id);

    return this.get(id)!;
  }

  get(id: string): RecommendationHistoryRecord | null {
    const row = this.db
      .prepare('SELECT * FROM recommendation_history WHERE id = ?')
      .get(id) as unknown as HistoryRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  getRecentTaskIds(limit = 5): string[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT task_id FROM recommendation_history
         WHERE task_id IS NOT NULL
         ORDER BY recommended_at DESC
         LIMIT ?`,
      )
      .all(limit) as unknown as Array<{ task_id: string }>;
    return rows.map((r) => r.task_id);
  }

  list(limit = 20): RecommendationHistoryRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM recommendation_history ORDER BY recommended_at DESC, rowid DESC LIMIT ?',
      )
      .all(limit) as unknown as HistoryRow[];
    return rows.map((r) => this.mapRow(r));
  }

  private mapRow(row: HistoryRow): RecommendationHistoryRecord {
    return {
      id: row.id,
      taskId: row.task_id,
      recommendedAt: row.recommended_at,
      outcome: row.outcome,
      idempotencyKey: row.idempotency_key,
      updatedAt: row.updated_at,
    };
  }
}
