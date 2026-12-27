import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { BlockerCategory } from '../agent/agent.schemas.js';
import { TaskStepsStore, type TaskStepRecord } from '../recommendations/task-steps.store.js';
import { assertTaskTransition } from '../recommendations/task.state-machine.js';
import type { TaskStatus } from '../recommendations/task.types.js';
import { FocusSessionError } from './focus-session.errors.js';
import { canTransitionFocus } from './focus-session.state-machine.js';
import type {
  CompleteFocusSessionRequest,
  FocusProgressEntry,
  FocusProgressRequest,
  FocusSessionRecord,
  FocusSessionStatus,
  InterruptFocusSessionRequest,
  StartFocusSessionRequest,
} from './focus-session.types.js';

interface FocusSessionRow {
  id: string;
  task_id: string | null;
  step_id: string | null;
  recommendation_history_id: string | null;
  task: string | null;
  original_intention: string;
  blocker: BlockerCategory | null;
  focus_status: FocusSessionStatus;
  first_action: string | null;
  next_action: string | null;
  remaining_work: string | null;
  planned_minutes: number | null;
  started_at: string;
  last_resumed_at: string | null;
  paused_at: string | null;
  interrupted_at: string | null;
  completed_at: string | null;
  interrupt_reason: string | null;
  active_seconds: number;
  created_at: string;
  updated_at: string;
}

interface ProgressRow {
  summary: string;
  remaining_work: string | null;
  next_action: string | null;
  notes: string | null;
  recorded_at: string;
}

export class FocusSessionService {
  private readonly nowFn: () => Date;

  constructor(
    private readonly db: DatabaseSync,
    options?: { nowFn?: () => Date },
  ) {
    this.nowFn = options?.nowFn ?? (() => new Date());
  }

  startSession(input: StartFocusSessionRequest): FocusSessionRecord {
    return this.inTransaction(() => {
      const taskRow = this.db
        .prepare('SELECT id, title, status, blocker, next_action FROM tasks WHERE id = ?')
        .get(input.taskId) as unknown as
        | {
            id: string;
            title: string;
            status: TaskStatus;
            blocker: BlockerCategory | null;
            next_action: string | null;
          }
        | undefined;

      if (!taskRow) {
        throw new FocusSessionError({
          code: 'TASK_NOT_FOUND',
          message: `Task not found: ${input.taskId}`,
          httpStatus: 404,
        });
      }

      if (taskRow.status === 'DONE') {
        throw new FocusSessionError({
          code: 'TASK_ALREADY_DONE',
          message: 'Cannot start a focus session for a completed task.',
          httpStatus: 409,
        });
      }

      const activeRow = this.db
        .prepare("SELECT id FROM sessions WHERE focus_status = 'ACTIVE' LIMIT 1")
        .get() as unknown as { id: string } | undefined;

      if (activeRow) {
        throw new FocusSessionError({
          code: 'ACTIVE_SESSION_EXISTS',
          message: `An active focus session already exists (${activeRow.id}). Pause, interrupt, or complete it first.`,
          httpStatus: 409,
        });
      }

      const now = this.nowFn().toISOString();

      // Validate and update recommendation history atomically when provided
      if (input.recommendationHistoryId) {
        const recRow = this.db
          .prepare('SELECT id FROM recommendation_history WHERE id = ?')
          .get(input.recommendationHistoryId) as unknown as { id: string } | undefined;

        if (!recRow) {
          throw new FocusSessionError({
            code: 'RECOMMENDATION_NOT_FOUND',
            message: `Recommendation history entry not found: ${input.recommendationHistoryId}`,
            httpStatus: 404,
          });
        }

        this.db
          .prepare(
            "UPDATE recommendation_history SET outcome = 'STARTED', updated_at = ? WHERE id = ?",
          )
          .run(now, input.recommendationHistoryId);
      }

      // Transition task to IN_PROGRESS
      assertTaskTransition(taskRow.status, 'IN_PROGRESS');
      this.db
        .prepare("UPDATE tasks SET status = 'IN_PROGRESS', updated_at = ? WHERE id = ?")
        .run(now, taskRow.id);

      // Resolve and activate the target step (auto-create initial step if task has none yet!)
      const stepsStore = new TaskStepsStore(this.db);
      let activeStep: TaskStepRecord | null = null;
      if (input.stepId) {
        const candidate = stepsStore.get(input.stepId, taskRow.id);
        if (!candidate) {
          throw new FocusSessionError({
            code: 'INVALID_STEP',
            message: `Task step not found for this task: ${input.stepId}`,
            httpStatus: 404,
          });
        }
        activeStep = stepsStore.activateStep(taskRow.id, candidate.id);
      } else {
        const existingSteps = stepsStore.listByTask(taskRow.id);
        if (existingSteps.length === 0) {
          const initialTitle = input.firstAction ?? taskRow.next_action;
          if (initialTitle && initialTitle.trim().length > 0) {
            activeStep = stepsStore.create(taskRow.id, {
              title: initialTitle.trim(),
              status: 'IN_PROGRESS',
            });
          }
        } else {
          const nextStep = stepsStore.getNextUnfinished(taskRow.id);
          if (nextStep) {
            activeStep = stepsStore.activateStep(taskRow.id, nextStep.id);
          }
        }
      }

      const id = crypto.randomUUID();
      const firstAction =
        input.firstAction ??
        activeStep?.actionDescription ??
        activeStep?.title ??
        taskRow.next_action ??
        null;

      this.db
        .prepare(
          `INSERT INTO sessions (
            id, state, original_intention, source, task, blocker,
            first_action, next_action, task_id, step_id, recommendation_history_id,
            planned_minutes, focus_status, started_at, last_resumed_at,
            active_seconds, version, created_at, updated_at
          ) VALUES (?, 'WORKING', ?, 'text', ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, 0, 1, ?, ?)`,
        )
        .run(
          id,
          taskRow.title,
          taskRow.title,
          taskRow.blocker,
          firstAction,
          firstAction,
          taskRow.id,
          activeStep?.id ?? null,
          input.recommendationHistoryId ?? null,
          input.plannedMinutes ?? activeStep?.suggestedMinutes ?? null,
          now,
          now,
          now,
          now,
        );

      return this.getSessionOrThrow(id);
    });
  }

  pauseSession(id: string): FocusSessionRecord {
    return this.inTransaction(() => {
      const row = this.getRowOrThrow(id);
      if (!canTransitionFocus(row.focus_status, 'PAUSED')) {
        throw new FocusSessionError({
          code: 'INVALID_FOCUS_TRANSITION',
          message: `Cannot pause focus session in status ${row.focus_status}.`,
          httpStatus: 409,
        });
      }

      const nowDate = this.nowFn();
      const now = nowDate.toISOString();
      const addedSeconds = this.computeDeltaSeconds(row, nowDate);
      const nextActiveSeconds = row.active_seconds + addedSeconds;

      this.db
        .prepare(
          `UPDATE sessions SET
            focus_status = 'PAUSED',
            state = 'PARKED',
            paused_at = ?,
            last_resumed_at = NULL,
            active_seconds = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(now, nextActiveSeconds, now, id);

      return this.getSessionOrThrow(id);
    });
  }

  resumeSession(id: string): FocusSessionRecord {
    return this.inTransaction(() => {
      const row = this.getRowOrThrow(id);
      if (!canTransitionFocus(row.focus_status, 'ACTIVE')) {
        throw new FocusSessionError({
          code: 'INVALID_FOCUS_TRANSITION',
          message: `Cannot resume focus session in status ${row.focus_status}.`,
          httpStatus: 409,
        });
      }

      const otherActive = this.db
        .prepare("SELECT id FROM sessions WHERE focus_status = 'ACTIVE' AND id != ? LIMIT 1")
        .get(id) as unknown as { id: string } | undefined;

      if (otherActive) {
        throw new FocusSessionError({
          code: 'ACTIVE_SESSION_EXISTS',
          message: `Another active focus session already exists (${otherActive.id}).`,
          httpStatus: 409,
        });
      }

      const now = this.nowFn().toISOString();
      this.db
        .prepare(
          `UPDATE sessions SET
            focus_status = 'ACTIVE',
            state = 'WORKING',
            last_resumed_at = ?,
            paused_at = NULL,
            interrupted_at = NULL,
            version = version + 1,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(now, now, id);

      if (row.task_id) {
        const taskRow = this.db
          .prepare('SELECT status FROM tasks WHERE id = ?')
          .get(row.task_id) as unknown as { status: TaskStatus } | undefined;
        if (taskRow && taskRow.status === 'PARKED') {
          this.db
            .prepare("UPDATE tasks SET status = 'IN_PROGRESS', updated_at = ? WHERE id = ?")
            .run(now, row.task_id);
        }
      }

      return this.getSessionOrThrow(id);
    });
  }

  recordProgress(
    id: string,
    input: FocusProgressRequest,
  ): { session: FocusSessionRecord; duplicate: boolean } {
    return this.inTransaction(() => {
      const row = this.getRowOrThrow(id);
      if (row.focus_status === 'COMPLETED') {
        throw new FocusSessionError({
          code: 'INVALID_FOCUS_TRANSITION',
          message: 'Cannot record progress on a completed focus session.',
          httpStatus: 409,
        });
      }

      if (input.idempotencyKey) {
        const existing = this.db
          .prepare(
            'SELECT id FROM session_progress WHERE session_id = ? AND idempotency_key = ?',
          )
          .get(id, input.idempotencyKey) as unknown as { id: number } | undefined;
        if (existing) {
          return { session: this.getSessionOrThrow(id), duplicate: true };
        }
      }

      const now = this.nowFn().toISOString();
      this.db
        .prepare(
          `INSERT INTO session_progress (
            session_id, summary, remaining_work, next_action, notes, idempotency_key, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.completed,
          input.remaining ?? null,
          input.nextAction ?? null,
          input.notes ?? null,
          input.idempotencyKey ?? null,
          now,
        );

      const nextRemaining = input.remaining !== undefined ? input.remaining : row.remaining_work;
      const nextAction = input.nextAction !== undefined ? input.nextAction : row.next_action;

      this.db
        .prepare(
          `UPDATE sessions SET
            remaining_work = ?,
            next_action = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(nextRemaining, nextAction, now, id);

      if (row.task_id && input.nextAction) {
        this.db
          .prepare('UPDATE tasks SET next_action = ?, updated_at = ? WHERE id = ?')
          .run(input.nextAction, now, row.task_id);
      }

      return { session: this.getSessionOrThrow(id), duplicate: false };
    });
  }

  interruptSession(id: string, input: InterruptFocusSessionRequest): FocusSessionRecord {
    return this.inTransaction(() => {
      const row = this.getRowOrThrow(id);
      if (!canTransitionFocus(row.focus_status, 'INTERRUPTED')) {
        throw new FocusSessionError({
          code: 'INVALID_FOCUS_TRANSITION',
          message: `Cannot interrupt focus session in status ${row.focus_status}.`,
          httpStatus: 409,
        });
      }

      const nowDate = this.nowFn();
      const now = nowDate.toISOString();
      const nextActiveSeconds = row.active_seconds + this.computeDeltaSeconds(row, nowDate);
      const nextRemaining = input.remaining !== undefined ? input.remaining : row.remaining_work;
      const nextAction = input.nextAction !== undefined ? input.nextAction : row.next_action;

      this.db
        .prepare(
          `UPDATE sessions SET
            focus_status = 'INTERRUPTED',
            state = 'PARKED',
            interrupted_at = ?,
            last_resumed_at = NULL,
            interrupt_reason = ?,
            remaining_work = ?,
            next_action = ?,
            active_seconds = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(
          now,
          input.reason ?? null,
          nextRemaining,
          nextAction,
          nextActiveSeconds,
          now,
          id,
        );

      // Keep task unfinished (PARKED) while preserving restart point
      if (row.task_id) {
        const taskRow = this.db
          .prepare('SELECT status FROM tasks WHERE id = ?')
          .get(row.task_id) as unknown as { status: TaskStatus } | undefined;
        if (taskRow && taskRow.status !== 'DONE') {
          this.db
            .prepare(
              "UPDATE tasks SET status = 'PARKED', next_action = COALESCE(?, next_action), updated_at = ? WHERE id = ?",
            )
            .run(nextAction, now, row.task_id);
        }
      }

      return this.getSessionOrThrow(id);
    });
  }

  completeSession(
    id: string,
    input: CompleteFocusSessionRequest,
  ): {
    session: FocusSessionRecord;
    alreadyCompleted: boolean;
    taskStatus: TaskStatus | null;
    nextUnfinishedStep: TaskStepRecord | null;
  } {
    return this.inTransaction(() => {
      const row = this.getRowOrThrow(id);
      const stepsStore = new TaskStepsStore(this.db);

      // Idempotent completion retry
      if (row.focus_status === 'COMPLETED') {
        const taskRow = row.task_id
          ? (this.db
              .prepare('SELECT status FROM tasks WHERE id = ?')
              .get(row.task_id) as unknown as { status: TaskStatus } | undefined)
          : undefined;
        return {
          session: this.getSessionOrThrow(id),
          alreadyCompleted: true,
          taskStatus: taskRow?.status ?? null,
          nextUnfinishedStep: row.task_id ? stepsStore.getNextUnfinished(row.task_id) : null,
        };
      }

      if (!canTransitionFocus(row.focus_status, 'COMPLETED')) {
        throw new FocusSessionError({
          code: 'INVALID_FOCUS_TRANSITION',
          message: `Cannot complete focus session in status ${row.focus_status}.`,
          httpStatus: 409,
        });
      }

      const nowDate = this.nowFn();
      const now = nowDate.toISOString();
      const nextActiveSeconds = row.active_seconds + this.computeDeltaSeconds(row, nowDate);
      const explicitMarkTaskDone = input.markTaskDone === true;

      // Optional explicit step completion (never completes the parent task on its own).
      if (input.completedStepId && row.task_id) {
        const step = stepsStore.get(input.completedStepId, row.task_id);
        if (!step) {
          throw new FocusSessionError({
            code: 'INVALID_STEP',
            message: `Task step not found for this task: ${input.completedStepId}`,
            httpStatus: 404,
          });
        }
        if (!step.isCompleted) {
          stepsStore.update(row.task_id, step.id, { isCompleted: true });
        }
      }

      const nextUnfinishedStep = row.task_id
        ? stepsStore.getNextUnfinished(row.task_id)
        : null;

      const resolvedRemaining =
        input.remaining !== undefined ? input.remaining : row.remaining_work;
      const resolvedNextAction = explicitMarkTaskDone
        ? null
        : (input.nextAction ??
          (row.next_action && row.next_action !== row.first_action ? row.next_action : null) ??
          nextUnfinishedStep?.title ??
          row.next_action ??
          null);

      // Only insert a progress row when the user actually recorded a summary
      // (avoids polluting history with synthetic "Session completed" entries).
      if (input.summary && input.summary.trim().length > 0) {
        this.db
          .prepare(
            `INSERT INTO session_progress (
              session_id, summary, remaining_work, next_action, notes, recorded_at
            ) VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.summary.trim(),
            input.remaining ?? null,
            explicitMarkTaskDone ? null : (input.nextAction ?? nextUnfinishedStep?.title ?? null),
            input.notes ?? null,
            now,
          );
      }

      this.db
        .prepare(
          `UPDATE sessions SET
            focus_status = 'COMPLETED',
            state = 'DONE',
            completed_at = ?,
            last_resumed_at = NULL,
            active_seconds = ?,
            remaining_work = ?,
            next_action = ?,
            version = version + 1,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(now, nextActiveSeconds, resolvedRemaining, resolvedNextAction, now, id);

      let taskStatus: TaskStatus | null = null;
      if (row.task_id) {
        const taskRow = this.db
          .prepare('SELECT status FROM tasks WHERE id = ?')
          .get(row.task_id) as unknown as { status: TaskStatus } | undefined;

        if (taskRow) {
          if (explicitMarkTaskDone && taskRow.status !== 'DONE') {
            this.db
              .prepare("UPDATE tasks SET status = 'DONE', updated_at = ? WHERE id = ?")
              .run(now, row.task_id);
            taskStatus = 'DONE';
          } else {
            // Preserve parent task as IN_PROGRESS (never auto-complete on session end)
            if (resolvedNextAction && taskRow.status !== 'DONE') {
              this.db
                .prepare('UPDATE tasks SET next_action = ?, updated_at = ? WHERE id = ?')
                .run(resolvedNextAction, now, row.task_id);
            }
            taskStatus = taskRow.status;
          }
        }
      }

      return {
        session: this.getSessionOrThrow(id),
        alreadyCompleted: false,
        taskStatus,
        nextUnfinishedStep,
      };
    });
  }

  getActiveSession(): FocusSessionRecord | null {
    const row = this.db
      .prepare("SELECT * FROM sessions WHERE focus_status = 'ACTIVE' LIMIT 1")
      .get() as unknown as FocusSessionRow | undefined;
    return row ? this.hydrate(row) : null;
  }

  getHistory(limit = 20): FocusSessionRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM sessions
         WHERE focus_status IS NOT NULL
         ORDER BY started_at DESC, rowid DESC
         LIMIT ?`,
      )
      .all(limit) as unknown as FocusSessionRow[];
    return rows.map((r) => this.hydrate(r));
  }

  private computeDeltaSeconds(row: FocusSessionRow, nowDate: Date): number {
    if (row.focus_status !== 'ACTIVE' || !row.last_resumed_at) {
      return 0;
    }
    const startMs = Date.parse(row.last_resumed_at);
    if (Number.isNaN(startMs)) return 0;
    return Math.max(0, Math.floor((nowDate.getTime() - startMs) / 1000));
  }

  private getRowOrThrow(id: string): FocusSessionRow {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE id = ? AND focus_status IS NOT NULL')
      .get(id) as unknown as FocusSessionRow | undefined;
    if (!row) {
      throw new FocusSessionError({
        code: 'FOCUS_SESSION_NOT_FOUND',
        message: `Focus session not found: ${id}`,
        httpStatus: 404,
      });
    }
    return row;
  }

  private getSessionOrThrow(id: string): FocusSessionRecord {
    return this.hydrate(this.getRowOrThrow(id));
  }

  private hydrate(row: FocusSessionRow): FocusSessionRecord {
    const progressRows = this.db
      .prepare(
        'SELECT summary, remaining_work, next_action, notes, recorded_at FROM session_progress WHERE session_id = ? ORDER BY id ASC',
      )
      .all(row.id) as unknown as ProgressRow[];

    const progress: FocusProgressEntry[] = progressRows.map((p) => ({
      summary: p.summary,
      remainingWork: p.remaining_work,
      nextAction: p.next_action,
      notes: p.notes,
      recordedAt: p.recorded_at,
    }));

    return {
      id: row.id,
      taskId: row.task_id,
      stepId: row.step_id ?? null,
      recommendationHistoryId: row.recommendation_history_id,
      title: row.task ?? row.original_intention,
      blocker: row.blocker,
      focusStatus: row.focus_status,
      firstAction: row.first_action,
      nextAction: row.next_action,
      remainingWork: row.remaining_work,
      plannedMinutes: row.planned_minutes,
      startedAt: row.started_at,
      lastResumedAt: row.last_resumed_at,
      pausedAt: row.paused_at,
      interruptedAt: row.interrupted_at,
      completedAt: row.completed_at,
      interruptReason: row.interrupt_reason,
      activeSeconds: row.active_seconds,
      progress,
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
