import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { BlockerCategory } from '../agent/agent.schemas.js';
import { assertTaskTransition } from './task.state-machine.js';
import type {
  CreateTaskRequest,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  UpdateTaskRequest,
} from './task.types.js';

interface TaskRow {
  id: string;
  session_id: string | null;
  title: string;
  description: string | null;
  estimated_minutes: number | null;
  priority: TaskPriority;
  due_at: string | null;
  status: TaskStatus;
  blocker: BlockerCategory | null;
  next_action: string | null;
  created_at: string;
  updated_at: string;
}

export class TaskNotFoundError extends Error {
  constructor(id: string) {
    super(`Task not found: ${id}`);
    this.name = 'TaskNotFoundError';
  }
}

export class TaskStore {
  constructor(private readonly db: DatabaseSync) {}

  create(input: CreateTaskRequest, idempotencyKey?: string): TaskRecord {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO tasks (
          id, session_id, title, description, estimated_minutes,
          priority, due_at, status, blocker, next_action, confirm_idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.sessionId ?? null,
        input.title,
        input.description ?? null,
        input.estimatedMinutes ?? null,
        input.priority ?? 'MEDIUM',
        input.dueAt ?? null,
        input.status ?? 'TODO',
        input.blocker ?? null,
        input.nextAction ?? null,
        idempotencyKey ?? null,
        now,
        now,
      );

    return this.get(id)!;
  }

  findByConfirmIdempotencyKey(key: string): TaskRecord | null {
    const row = this.db
      .prepare('SELECT * FROM tasks WHERE confirm_idempotency_key = ?')
      .get(key) as unknown as TaskRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  get(id: string): TaskRecord | null {
    const row = this.db
      .prepare('SELECT * FROM tasks WHERE id = ?')
      .get(id) as unknown as TaskRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  list(): TaskRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM tasks ORDER BY updated_at DESC, id ASC')
      .all() as unknown as TaskRow[];
    return rows.map((r) => this.mapRow(r));
  }

  update(id: string, patch: UpdateTaskRequest): TaskRecord {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.get(id);
      if (!existing) {
        throw new TaskNotFoundError(id);
      }

      const nextStatus = patch.status ?? existing.status;
      assertTaskTransition(existing.status, nextStatus);

      const now = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE tasks SET
            title = ?,
            description = ?,
            estimated_minutes = ?,
            priority = ?,
            due_at = ?,
            status = ?,
            blocker = ?,
            next_action = ?,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(
          patch.title ?? existing.title,
          patch.description !== undefined ? patch.description : existing.description,
          patch.estimatedMinutes !== undefined ? patch.estimatedMinutes : existing.estimatedMinutes,
          patch.priority ?? existing.priority,
          patch.dueAt !== undefined ? patch.dueAt : existing.dueAt,
          nextStatus,
          patch.blocker !== undefined ? patch.blocker : existing.blocker,
          patch.nextAction !== undefined ? patch.nextAction : existing.nextAction,
          now,
          id,
        );

      const updated = this.get(id)!;
      this.db.exec('COMMIT;');
      return updated;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  delete(id: string): boolean {
    const res = this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  private mapRow(row: TaskRow): TaskRecord {
    return {
      id: row.id,
      sessionId: row.session_id,
      title: row.title,
      description: row.description,
      estimatedMinutes: row.estimated_minutes,
      priority: row.priority,
      dueAt: row.due_at,
      status: row.status,
      blocker: row.blocker,
      nextAction: row.next_action,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
