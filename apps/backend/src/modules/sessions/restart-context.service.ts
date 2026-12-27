import type { DatabaseSync } from 'node:sqlite';
import type { BlockerCategory } from '../agent/agent.schemas.js';
import { TaskStepsStore, type TaskStepRecord } from '../recommendations/task-steps.store.js';
import { TaskNotFoundError } from '../recommendations/task.store.js';
import type { TaskStatus } from '../recommendations/task.types.js';
import { FocusSessionError } from './focus-session.errors.js';
import type { FocusProgressEntry, FocusSessionStatus } from './focus-session.types.js';

export interface RestartInterventionGuidance {
  blocker: BlockerCategory | null;
  strategy: string;
  suggestion: string;
}

export interface RestartContext {
  sessionId: string | null;
  taskId: string | null;
  task: {
    title: string;
    description: string | null;
    status: TaskStatus | null;
  };
  lastSessionStatus: FocusSessionStatus | null;
  lastBlocker: BlockerCategory | null;
  completedWork: FocusProgressEntry[];
  remainingWork: string | null;
  suggestedNextAction: string | null;
  needsNextActionPrompt: boolean;
  steps: TaskStepRecord[];
  nextUnfinishedStep: TaskStepRecord | null;
  totalActiveSeconds: number;
  lastSessionActiveSeconds: number;
  sessionCount: number;
  lastInterruption: {
    type: 'PAUSED' | 'INTERRUPTED';
    at: string;
    reason: string | null;
  } | null;
  intervention: RestartInterventionGuidance;
  restartMessage: string;
}

interface SessionRow {
  id: string;
  task_id: string | null;
  task: string | null;
  original_intention: string;
  blocker: BlockerCategory | null;
  focus_status: FocusSessionStatus;
  first_action: string | null;
  next_action: string | null;
  remaining_work: string | null;
  paused_at: string | null;
  interrupted_at: string | null;
  interrupt_reason: string | null;
  active_seconds: number;
  started_at: string;
}

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  blocker: BlockerCategory | null;
  next_action: string | null;
}

interface ProgressRow {
  summary: string;
  remaining_work: string | null;
  next_action: string | null;
  notes: string | null;
  recorded_at: string;
}

function buildBlockerGuidance(blocker: BlockerCategory | null): RestartInterventionGuidance {
  switch (blocker) {
    case 'OVERWHELM':
      return {
        blocker,
        strategy: 'SMALLER_STEP',
        suggestion: 'Shrink your next action to a tiny 5-minute piece so starting feels light.',
      };
    case 'UNCERTAINTY':
      return {
        blocker,
        strategy: 'CLARIFY_STEP',
        suggestion: 'Write down the one unclear question or detail before continuing the task.',
      };
    case 'DISTRACTION':
      return {
        blocker,
        strategy: 'REFOCUS_ANCHOR',
        suggestion: 'Close the distraction and return straight to the saved next action.',
      };
    case 'FEAR_PERFECTIONISM':
      return {
        blocker,
        strategy: 'ROUGH_ATTEMPT',
        suggestion: 'Aim for a small, imperfect first pass that you can edit later.',
      };
    case 'LOW_ENERGY':
      return {
        blocker,
        strategy: 'SHORT_INTERVAL',
        suggestion: 'Try a manageable 10-minute interval and stop once that checkpoint is reached.',
      };
    case 'BOREDOM':
      return {
        blocker,
        strategy: 'SHORT_SPRINT',
        suggestion: 'Set a short countdown for a single small unit of work to regain momentum.',
      };
    case 'OTHER':
    default:
      return {
        blocker,
        strategy: 'DIRECT_RESUME',
        suggestion: 'Pick up directly from your last saved checkpoint.',
      };
  }
}

function formatFocusDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0 minutes';
  const mins = Math.floor(totalSeconds / 60);
  if (mins === 0) return `${totalSeconds} seconds`;
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0
    ? `${hours} hour${hours === 1 ? '' : 's'}`
    : `${hours} hour${hours === 1 ? '' : 's'} ${rem} minute${rem === 1 ? '' : 's'}`;
}

/**
 * Pure deterministic service that builds a reliable restart context strictly from persisted SQLite data.
 * Never invents progress, never resets accumulated active focus time, and never counts paused time.
 */
export class RestartContextService {
  constructor(private readonly db: DatabaseSync) {}

  getSessionRestartContext(sessionId: string): RestartContext {
    const session = this.db
      .prepare('SELECT * FROM sessions WHERE id = ? AND focus_status IS NOT NULL')
      .get(sessionId) as unknown as SessionRow | undefined;

    if (!session) {
      throw new FocusSessionError({
        code: 'FOCUS_SESSION_NOT_FOUND',
        message: `Focus session not found: ${sessionId}`,
        httpStatus: 404,
      });
    }

    const task = session.task_id
      ? ((this.db
          .prepare('SELECT id, title, description, status, blocker, next_action FROM tasks WHERE id = ?')
          .get(session.task_id) as unknown as TaskRow | undefined) ?? null)
      : null;

    const relatedSessions = session.task_id
      ? (this.db
          .prepare(
            'SELECT * FROM sessions WHERE task_id = ? AND focus_status IS NOT NULL ORDER BY started_at DESC, rowid DESC',
          )
          .all(session.task_id) as unknown as SessionRow[])
      : [session];

    return this.buildContext({
      primarySession: session,
      allSessions: relatedSessions,
      task,
    });
  }

  getTaskRestartContext(taskId: string): RestartContext {
    const task = this.db
      .prepare('SELECT id, title, description, status, blocker, next_action FROM tasks WHERE id = ?')
      .get(taskId) as unknown as TaskRow | undefined;

    if (!task) {
      throw new TaskNotFoundError(taskId);
    }

    const relatedSessions = this.db
      .prepare(
        'SELECT * FROM sessions WHERE task_id = ? AND focus_status IS NOT NULL ORDER BY started_at DESC, rowid DESC',
      )
      .all(taskId) as unknown as SessionRow[];

    return this.buildContext({
      primarySession: relatedSessions[0] ?? null,
      allSessions: relatedSessions,
      task,
    });
  }

  private buildContext(params: {
    primarySession: SessionRow | null;
    allSessions: SessionRow[];
    task: TaskRow | null;
  }): RestartContext {
    const { primarySession, allSessions, task } = params;

    const sessionIds = allSessions.map((s) => s.id);
    const completedWork: FocusProgressEntry[] = [];
    if (sessionIds.length > 0) {
      const placeholders = sessionIds.map(() => '?').join(', ');
      const progressRows = this.db
        .prepare(
          `SELECT summary, remaining_work, next_action, notes, recorded_at
           FROM session_progress
           WHERE session_id IN (${placeholders})
           ORDER BY recorded_at ASC, id ASC`,
        )
        .all(...sessionIds) as unknown as ProgressRow[];

      for (const p of progressRows) {
        if (p.summary.trim().toLowerCase() === 'session completed') continue;
        completedWork.push({
          summary: p.summary,
          remainingWork: p.remaining_work,
          nextAction: p.next_action,
          notes: p.notes,
          recordedAt: p.recorded_at,
        });
      }
    }

    const totalActiveSeconds = allSessions.reduce((sum, s) => sum + (s.active_seconds ?? 0), 0);
    const lastSessionActiveSeconds = primarySession?.active_seconds ?? 0;

    // Pick most recent valid remaining work and next action (never invent missing progress)
    let latestProgressNextAction: string | null = null;
    let latestProgressRemaining: string | null = null;
    for (let i = completedWork.length - 1; i >= 0; i--) {
      if (!latestProgressNextAction && completedWork[i].nextAction?.trim()) {
        latestProgressNextAction = completedWork[i].nextAction!.trim();
      }
      if (!latestProgressRemaining && completedWork[i].remainingWork?.trim()) {
        latestProgressRemaining = completedWork[i].remainingWork!.trim();
      }
      if (latestProgressNextAction && latestProgressRemaining) break;
    }

    const stepsStore = new TaskStepsStore(this.db);
    const steps = task ? stepsStore.listByTask(task.id) : [];
    const nextUnfinishedStep = steps.find((st) => !st.isCompleted) ?? null;

    const remainingWork = primarySession?.remaining_work?.trim() || latestProgressRemaining || null;
    // A completed focus session does NOT mean the parent task is completed!
    const isCompleted = task?.status === 'DONE';

    const suggestedNextAction = isCompleted
      ? null
      : latestProgressNextAction ||
        primarySession?.next_action?.trim() ||
        nextUnfinishedStep?.title ||
        task?.next_action?.trim() ||
        primarySession?.first_action?.trim() ||
        null;

    const needsNextActionPrompt = !isCompleted && suggestedNextAction === null;
    const lastBlocker = primarySession?.blocker ?? task?.blocker ?? null;
    const intervention = buildBlockerGuidance(lastBlocker);

    let lastInterruption: RestartContext['lastInterruption'] = null;
    if (primarySession?.focus_status === 'INTERRUPTED' && primarySession.interrupted_at) {
      lastInterruption = {
        type: 'INTERRUPTED',
        at: primarySession.interrupted_at,
        reason: primarySession.interrupt_reason,
      };
    } else if (primarySession?.focus_status === 'PAUSED' && primarySession.paused_at) {
      lastInterruption = {
        type: 'PAUSED',
        at: primarySession.paused_at,
        reason: null,
      };
    }

    const title = task?.title ?? primarySession?.task ?? primarySession?.original_intention ?? 'Task';
    const restartMessage = this.composeRestartMessage({
      title,
      isCompleted,
      completedCount: completedWork.length,
      lastCompletedSummary: completedWork.length > 0 ? completedWork[completedWork.length - 1].summary : null,
      remainingWork,
      suggestedNextAction,
      totalActiveSeconds,
      intervention,
    });

    return {
      sessionId: primarySession?.id ?? null,
      taskId: task?.id ?? primarySession?.task_id ?? null,
      task: {
        title,
        description: task?.description ?? null,
        status: task?.status ?? null,
      },
      lastSessionStatus: primarySession?.focus_status ?? null,
      lastBlocker,
      completedWork,
      remainingWork,
      suggestedNextAction,
      needsNextActionPrompt,
      steps,
      nextUnfinishedStep,
      totalActiveSeconds,
      lastSessionActiveSeconds,
      sessionCount: allSessions.length,
      lastInterruption,
      intervention,
      restartMessage,
    };
  }

  private composeRestartMessage(params: {
    title: string;
    isCompleted: boolean;
    completedCount: number;
    lastCompletedSummary: string | null;
    remainingWork: string | null;
    suggestedNextAction: string | null;
    totalActiveSeconds: number;
    intervention: RestartInterventionGuidance;
  }): string {
    if (params.isCompleted) {
      const duration = formatFocusDuration(params.totalActiveSeconds);
      return `"${params.title}" is completed (${duration} active focus recorded).`;
    }

    const parts: string[] = [];
    if (params.totalActiveSeconds > 0) {
      parts.push(
        `You already put ${formatFocusDuration(params.totalActiveSeconds)} into "${params.title}".`,
      );
    } else {
      parts.push(`Ready to begin "${params.title}".`);
    }

    if (params.lastCompletedSummary) {
      parts.push(`Last completed: ${params.lastCompletedSummary}.`);
    }
    if (params.remainingWork) {
      parts.push(`Remaining: ${params.remainingWork}.`);
    }
    if (params.suggestedNextAction) {
      parts.push(`Next step: ${params.suggestedNextAction}`);
    } else {
      parts.push('What small step do you want to take next?');
    }

    parts.push(params.intervention.suggestion);
    return parts.join(' ');
  }
}
