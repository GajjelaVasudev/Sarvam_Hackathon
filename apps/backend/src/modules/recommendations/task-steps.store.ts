import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { TaskNotFoundError } from './task.store.js';

export const TASK_STEP_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE', 'PARKED'] as const;
export const taskStepStatusSchema = z.enum(TASK_STEP_STATUSES);
export type TaskStepStatus = z.infer<typeof taskStepStatusSchema>;

export interface TaskStepRecord {
  id: string;
  taskId: string;
  title: string;
  actionDescription: string | null;
  expectedOutcome: string | null;
  suggestedMinutes: number | null;
  reason: string | null;
  sourceSessionId: string | null;
  generationIdempotencyKey: string | null;
  position: number;
  status: TaskStepStatus;
  isCompleted: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const createTaskStepSchema = z.object({
  title: z.string({ required_error: 'title is required' }).trim().min(1).max(200),
  actionDescription: z.string().trim().min(1).max(1000).nullable().optional(),
  expectedOutcome: z.string().trim().min(1).max(500).nullable().optional(),
  suggestedMinutes: z.number().int().min(5).max(240).nullable().optional(),
  reason: z.string().trim().min(1).max(500).nullable().optional(),
  sourceSessionId: z.string().trim().min(1).nullable().optional(),
  generationIdempotencyKey: z.string().trim().min(1).max(160).nullable().optional(),
  status: taskStepStatusSchema.optional().default('TODO'),
  position: z.number().int().min(0).optional(),
});

export type CreateTaskStepRequest = z.infer<typeof createTaskStepSchema>;

export const updateTaskStepSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  actionDescription: z.string().trim().min(1).max(1000).nullable().optional(),
  expectedOutcome: z.string().trim().min(1).max(500).nullable().optional(),
  suggestedMinutes: z.number().int().min(5).max(240).nullable().optional(),
  reason: z.string().trim().min(1).max(500).nullable().optional(),
  status: taskStepStatusSchema.optional(),
  isCompleted: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

export type UpdateTaskStepRequest = z.infer<typeof updateTaskStepSchema>;

interface TaskStepRow {
  id: string;
  task_id: string;
  title: string;
  action_description: string | null;
  expected_outcome: string | null;
  suggested_minutes: number | null;
  reason: string | null;
  source_session_id: string | null;
  generation_idempotency_key: string | null;
  position: number;
  status: TaskStepStatus;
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

  findByGenerationKey(key: string): TaskStepRecord | null {
    const row = this.db
      .prepare('SELECT * FROM task_steps WHERE generation_idempotency_key = ?')
      .get(key) as unknown as TaskStepRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  getNextUnfinished(taskId: string): TaskStepRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM task_steps
         WHERE task_id = ? AND status != 'DONE' AND is_completed = 0
         ORDER BY
           CASE status WHEN 'IN_PROGRESS' THEN 0 WHEN 'TODO' THEN 1 ELSE 2 END ASC,
           position ASC,
           created_at ASC,
           id ASC
         LIMIT 1`,
      )
      .get(taskId) as unknown as TaskStepRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  create(taskId: string, input: Partial<CreateTaskStepRequest> & { title: string }): TaskStepRecord {
    const task = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(taskId) as
      | { id: string }
      | undefined;
    if (!task) {
      throw new TaskNotFoundError(taskId);
    }

    if (input.generationIdempotencyKey) {
      const existing = this.findByGenerationKey(input.generationIdempotencyKey);
      if (existing) {
        return existing;
      }
    }

    const maxPosRow = this.db
      .prepare('SELECT MAX(position) AS max_pos FROM task_steps WHERE task_id = ?')
      .get(taskId) as unknown as { max_pos: number | null };
    const nextPosition = input.position ?? (maxPosRow?.max_pos != null ? maxPosRow.max_pos + 1 : 0);

    const status: TaskStepStatus = input.status ?? 'TODO';
    const isCompleted = status === 'DONE';
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO task_steps (
          id, task_id, title, action_description, expected_outcome,
          suggested_minutes, reason, source_session_id, generation_idempotency_key,
          position, status, is_completed, completed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        taskId,
        input.title,
        input.actionDescription ?? null,
        input.expectedOutcome ?? null,
        input.suggestedMinutes ?? null,
        input.reason ?? null,
        input.sourceSessionId ?? null,
        input.generationIdempotencyKey ?? null,
        nextPosition,
        status,
        isCompleted ? 1 : 0,
        isCompleted ? now : null,
        now,
        now,
      );

    return this.get(id)!;
  }

  activateStep(taskId: string, stepId: string): TaskStepRecord {
    const existing = this.get(stepId, taskId);
    if (!existing) {
      throw new TaskStepNotFoundError(stepId);
    }
    if (existing.status === 'DONE' || existing.isCompleted) {
      return existing;
    }
    return this.update(taskId, stepId, { status: 'IN_PROGRESS' });
  }

  update(taskId: string, stepId: string, patch: UpdateTaskStepRequest): TaskStepRecord {
    const existing = this.get(stepId, taskId);
    if (!existing) {
      throw new TaskStepNotFoundError(stepId);
    }

    let nextStatus: TaskStepStatus = patch.status ?? existing.status;
    let nextCompleted = existing.isCompleted;

    if (patch.status !== undefined) {
      nextStatus = patch.status;
      nextCompleted = patch.status === 'DONE';
    } else if (patch.isCompleted !== undefined) {
      nextCompleted = patch.isCompleted;
      nextStatus = patch.isCompleted ? 'DONE' : existing.status === 'DONE' ? 'TODO' : existing.status;
    }

    const now = new Date().toISOString();
    const nextCompletedAt =
      nextCompleted === existing.isCompleted
        ? existing.completedAt
        : nextCompleted
          ? (existing.completedAt ?? now)
          : null;

    this.db
      .prepare(
        `UPDATE task_steps SET
          title = ?,
          action_description = ?,
          expected_outcome = ?,
          suggested_minutes = ?,
          reason = ?,
          position = ?,
          status = ?,
          is_completed = ?,
          completed_at = ?,
          updated_at = ?
        WHERE id = ? AND task_id = ?`,
      )
      .run(
        patch.title ?? existing.title,
        patch.actionDescription !== undefined ? patch.actionDescription : existing.actionDescription,
        patch.expectedOutcome !== undefined ? patch.expectedOutcome : existing.expectedOutcome,
        patch.suggestedMinutes !== undefined ? patch.suggestedMinutes : existing.suggestedMinutes,
        patch.reason !== undefined ? patch.reason : existing.reason,
        patch.position ?? existing.position,
        nextStatus,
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
    const isCompleted = row.is_completed === 1 || row.status === 'DONE';
    return {
      id: row.id,
      taskId: row.task_id,
      title: row.title,
      actionDescription: row.action_description,
      expectedOutcome: row.expected_outcome,
      suggestedMinutes: row.suggested_minutes,
      reason: row.reason,
      sourceSessionId: row.source_session_id,
      generationIdempotencyKey: row.generation_idempotency_key,
      position: row.position,
      status: isCompleted ? 'DONE' : (row.status ?? 'TODO'),
      isCompleted,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
