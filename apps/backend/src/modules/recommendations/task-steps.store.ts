import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { TaskNotFoundError } from './task.store.js';

export interface TaskStepRecord {
  id: string;
  taskId: string;
  title: string;
  position: number;
  isCompleted: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const createTaskStepSchema = z.object({
  title: z.string({ required_error: 'title is required' }).trim().min(1).max(200),
  position: z.number().int().min(0).optional(),
});

export type CreateTaskStepRequest = z.infer<typeof createTaskStepSchema>;

export const updateTaskStepSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  isCompleted: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

export type UpdateTaskStepRequest = z.infer<typeof updateTaskStepSchema>;

interface TaskStepRow {
  id: string;
  task_id: string;
  title: string;
  position: number;
  is_completed: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export class TaskStepNotFoundError extends Error {
  constructor(stepId: string) {
    super(`Task step not found: ${stepId}`);
    this.name = 'TaskStepNotFoundError';
  }
}

export class TaskStepsStore {
  constructor(private readonly db: DatabaseSync) {}

  listByTask(taskId: string): TaskStepRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM task_steps WHERE task_id = ? ORDER BY position ASC, created_at ASC, id ASC',
      )
      .all(taskId) as unknown as TaskStepRow[];
    return rows.map((r) => this.mapRow(r));
  }

  get(stepId: string, taskId?: string): TaskStepRecord | null {
    const row = taskId
      ? (this.db
          .prepare('SELECT * FROM task_steps WHERE id = ? AND task_id = ?')
          .get(stepId, taskId) as unknown as TaskStepRow | undefined)
      : (this.db
          .prepare('SELECT * FROM task_steps WHERE id = ?')
          .get(stepId) as unknown as TaskStepRow | undefined);
    return row ? this.mapRow(row) : null;
  }

  getNextUnfinished(taskId: string): TaskStepRecord | null {
    const row = this.db
      .prepare(
        'SELECT * FROM task_steps WHERE task_id = ? AND is_completed = 0 ORDER BY position ASC, created_at ASC, id ASC LIMIT 1',
      )
      .get(taskId) as unknown as TaskStepRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  create(taskId: string, input: CreateTaskStepRequest): TaskStepRecord {
    const task = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(taskId) as
      | { id: string }
      | undefined;
    if (!task) {
      throw new TaskNotFoundError(taskId);
    }

    const maxPosRow = this.db
      .prepare('SELECT MAX(position) AS max_pos FROM task_steps WHERE task_id = ?')
      .get(taskId) as unknown as { max_pos: number | null };
    const nextPosition = input.position ?? (maxPosRow?.max_pos != null ? maxPosRow.max_pos + 1 : 0);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO task_steps (
          id, task_id, title, position, is_completed, completed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 0, NULL, ?, ?)`,
      )
      .run(id, taskId, input.title, nextPosition, now, now);

    return this.get(id)!;
  }

  update(taskId: string, stepId: string, patch: UpdateTaskStepRequest): TaskStepRecord {
    const existing = this.get(stepId, taskId);
    if (!existing) {
      throw new TaskStepNotFoundError(stepId);
    }

    const nextCompleted = patch.isCompleted ?? existing.isCompleted;
    const now = new Date().toISOString();
    const nextCompletedAt =
      patch.isCompleted === undefined
        ? existing.completedAt
        : nextCompleted
          ? (existing.completedAt ?? now)
          : null;

    this.db
      .prepare(
        `UPDATE task_steps SET
          title = ?,
          position = ?,
          is_completed = ?,
          completed_at = ?,
          updated_at = ?
        WHERE id = ? AND task_id = ?`,
      )
      .run(
        patch.title ?? existing.title,
        patch.position ?? existing.position,
        nextCompleted ? 1 : 0,
        nextCompletedAt,
        now,
        stepId,
        taskId,
      );

    return this.get(stepId, taskId)!;
  }

  delete(taskId: string, stepId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM task_steps WHERE id = ? AND task_id = ?')
      .run(stepId, taskId);
    return Number(res.changes) > 0;
  }

  private mapRow(row: TaskStepRow): TaskStepRecord {
    return {
      id: row.id,
      taskId: row.task_id,
      title: row.title,
      position: row.position,
      isCompleted: row.is_completed === 1,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
