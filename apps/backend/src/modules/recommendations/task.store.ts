import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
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
          priority, due_at, status, next_action, confirm_idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    const existing = this.get(id);
    if (!existing) {
      throw new TaskNotFoundError(id);
    }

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
        patch.status ?? existing.status,
        patch.nextAction !== undefined ? patch.nextAction : existing.nextAction,
        now,
        id,
      );

    return this.get(id)!;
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
      nextAction: row.next_action,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
