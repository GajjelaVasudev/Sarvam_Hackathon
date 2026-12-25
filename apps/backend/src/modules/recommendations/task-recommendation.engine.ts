import type { BlockerCategory } from '../agent/agent.schemas.js';
import type { FreeSlot } from '../calendar/calendar.availability.js';
import type { TaskPriority, TaskRecord } from './task.types.js';

export type RecommendationFitType = 'FULL' | 'STARTER_ACTION' | 'UNKNOWN_DURATION';

export interface TaskRecommendation {
  task: TaskRecord;
  slot: FreeSlot;
  fitType: RecommendationFitType;
  score: number;
  reasons: string[];
  explanation: string;
  suggestedFirstAction: string;
}

export interface RecommendTasksInput {
  tasks: TaskRecord[];
  freeSlots: FreeSlot[];
  currentBlocker?: BlockerCategory;
  recentlyRecommendedIds?: string[];
  maxAlternatives?: number;
  now?: Date;
  calendarComplete?: boolean;
  calendarWarning?: string | null;
}

export interface RecommendTasksResult {
  recommended: TaskRecommendation | null;
  alternatives: TaskRecommendation[];
  message: string;
  calendarComplete: boolean;
  calendarWarning: string | null;
}

const PRIORITY_SCORE: Record<TaskPriority, number> = {
  CRITICAL: 30,
  HIGH: 20,
  MEDIUM: 10,
  LOW: 5,
};

function selectBestSlotForTask(
  task: TaskRecord,
  freeSlots: FreeSlot[],
): { slot: FreeSlot; fitType: RecommendationFitType } | null {
  if (freeSlots.length === 0) return null;

  // Unknown duration: pick earliest available slot without inventing a duration
  if (task.estimatedMinutes === null) {
    return { slot: freeSlots[0], fitType: 'UNKNOWN_DURATION' };
  }

  // Prefer the earliest slot that fits the entire estimated duration
  const fullFit = freeSlots.find((s) => s.durationMinutes >= task.estimatedMinutes!);
  if (fullFit) {
    return { slot: fullFit, fitType: 'FULL' };
  }

  // Only allow a shorter slot when the task explicitly defines a smaller next action
  if (task.nextAction && task.nextAction.trim().length > 0) {
    return { slot: freeSlots[0], fitType: 'STARTER_ACTION' };
  }

  return null;
}

function buildSuggestedFirstAction(task: TaskRecord): string {
  if (task.nextAction && task.nextAction.trim().length > 0) {
    return task.nextAction.trim();
  }
  return `Open what you need for "${task.title}" and complete the first small step.`;
}

function buildExplanation(
  task: TaskRecord,
  slot: FreeSlot,
  fitType: RecommendationFitType,
  nowMs: number,
  firstAction: string,
): string {
  const parts: string[] = [`You have ${slot.durationMinutes} minutes available (${slot.localStart}–${slot.localEnd}).`];

  if (task.dueAt) {
    const dueMs = Date.parse(task.dueAt);
    if (!Number.isNaN(dueMs)) {
      const hoursUntil = (dueMs - nowMs) / 3_600_000;
      if (hoursUntil < 0) {
        parts.push(`"${task.title}" is overdue.`);
      } else if (hoursUntil <= 24) {
        parts.push(`"${task.title}" is due within 24 hours.`);
      } else if (hoursUntil <= 72) {
        parts.push(`"${task.title}" is due within 3 days.`);
      }
    }
  }

  if (fitType === 'FULL' && task.estimatedMinutes !== null) {
    parts.push(`It needs about ${task.estimatedMinutes} minutes and fits this window.`);
  } else if (fitType === 'STARTER_ACTION' && task.estimatedMinutes !== null) {
    parts.push(
      `It needs about ${task.estimatedMinutes} minutes, so use this window for its defined starter step.`,
    );
  } else if (fitType === 'UNKNOWN_DURATION') {
    parts.push(`Duration is not set yet, so start with a small step.`);
  }

  parts.push(`First step: ${firstAction}`);
  return parts.join(' ');
}

function scoreTask(params: {
  task: TaskRecord;
  slot: FreeSlot;
  fitType: RecommendationFitType;
  nowMs: number;
  currentBlocker?: BlockerCategory;
  recentlyRecommended: Set<string>;
  eligibleCount: number;
}): { score: number; reasons: string[] } {
  const { task, slot, fitType, nowMs, currentBlocker, recentlyRecommended, eligibleCount } = params;
  let score = 0;
  const reasons: string[] = [];

  // 1. Deadline urgency (never invent deadlines)
  if (task.dueAt) {
    const dueMs = Date.parse(task.dueAt);
    if (!Number.isNaN(dueMs)) {
      const hoursUntil = (dueMs - nowMs) / 3_600_000;
      if (hoursUntil < 0) {
        score += 50;
        reasons.push('Task is overdue');
      } else if (hoursUntil <= 24) {
        score += 40;
        reasons.push('Due within 24 hours');
      } else if (hoursUntil <= 72) {
        score += 25;
        reasons.push('Due within 3 days');
      } else if (hoursUntil <= 168) {
        score += 10;
        reasons.push('Due within 7 days');
      }
    }
  }

  // 2. Priority
  const priorityPts = PRIORITY_SCORE[task.priority];
  score += priorityPts;
  reasons.push(`Priority is ${task.priority}`);

  // 3. Time fit
  if (fitType === 'FULL') {
    score += 20;
    reasons.push(`Fits available ${slot.durationMinutes}-minute window`);
    if (task.estimatedMinutes !== null && slot.durationMinutes - task.estimatedMinutes <= 30) {
      score += 5;
      reasons.push('Close duration match for the slot');
    }
  } else if (fitType === 'STARTER_ACTION') {
    score += 8;
    reasons.push('Explicit next action fits this shorter window');
  } else {
    score += 10;
    reasons.push('Duration not specified; eligible for exploratory start');
  }

  // 4. Existing momentum / unfinished work
  if (task.status === 'IN_PROGRESS') {
    score += 15;
    reasons.push('Already in progress');
  } else if (task.status === 'PARKED') {
    score += 10;
    reasons.push('Previously parked with unfinished work');
  }

  // 5. Blocker compatibility
  if (currentBlocker === 'LOW_ENERGY') {
    if (task.estimatedMinutes !== null && task.estimatedMinutes <= 25) {
      score += 10;
      reasons.push('Short duration suits low energy');
    } else if (task.estimatedMinutes !== null && task.estimatedMinutes > 60) {
      score -= 10;
      reasons.push('Long task may be difficult with low energy');
    }
  } else if (currentBlocker === 'OVERWHELM' && task.nextAction) {
    score += 10;
    reasons.push('Has a concrete starter action to reduce overwhelm');
  } else if (
    (currentBlocker === 'FEAR_PERFECTIONISM' || currentBlocker === 'UNCERTAINTY') &&
    task.nextAction
  ) {
    score += 6;
    reasons.push('Defined next step lowers friction to begin');
  }

  // 6. Repeat avoidance when alternatives exist
  if (recentlyRecommended.has(task.id) && eligibleCount > 1) {
    score -= 15;
    reasons.push('Recently recommended; slightly deprioritized for variety');
  }

  return { score, reasons };
}

/**
 * Pure deterministic task recommendation engine.
 * Never mutates Calendar, never invokes an LLM, and never recommends completed tasks.
 */
export function recommendTasks(input: RecommendTasksInput): RecommendTasksResult {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const calendarComplete = input.calendarComplete ?? true;
  const calendarWarning = input.calendarWarning ?? null;
  const maxAlternatives = input.maxAlternatives ?? 3;
  const recentlyRecommended = new Set(input.recentlyRecommendedIds ?? []);

  if (!calendarComplete) {
    return {
      recommended: null,
      alternatives: [],
      message:
        calendarWarning ||
        'Calendar availability is incomplete; please retry before selecting a time slot.',
      calendarComplete: false,
      calendarWarning,
    };
  }

  const activeTasks = input.tasks.filter((t) => t.status !== 'DONE');
  if (activeTasks.length === 0) {
    return {
      recommended: null,
      alternatives: [],
      message: 'No active tasks found. Add a task to get a recommendation.',
      calendarComplete: true,
      calendarWarning: null,
    };
  }

  if (input.freeSlots.length === 0) {
    return {
      recommended: null,
      alternatives: [],
      message:
        'No suitable free-time window is available right now. Check a different date or update your working hours.',
      calendarComplete: true,
      calendarWarning: null,
    };
  }

  const matches: Array<{ task: TaskRecord; slot: FreeSlot; fitType: RecommendationFitType }> = [];
  for (const task of activeTasks) {
    const bestSlot = selectBestSlotForTask(task, input.freeSlots);
    if (bestSlot) {
      matches.push({ task, ...bestSlot });
    }
  }

  if (matches.length === 0) {
    return {
      recommended: null,
      alternatives: [],
      message:
        'None of your active tasks fit the available time windows. Add a smaller next action or a shorter task.',
      calendarComplete: true,
      calendarWarning: null,
    };
  }

  const scored: TaskRecommendation[] = matches.map((m) => {
    const { score, reasons } = scoreTask({
      task: m.task,
      slot: m.slot,
      fitType: m.fitType,
      nowMs,
      currentBlocker: input.currentBlocker,
      recentlyRecommended,
      eligibleCount: matches.length,
    });
    const suggestedFirstAction = buildSuggestedFirstAction(m.task);
    const explanation = buildExplanation(m.task, m.slot, m.fitType, nowMs, suggestedFirstAction);

    return {
      task: m.task,
      slot: m.slot,
      fitType: m.fitType,
      score,
      reasons,
      explanation,
      suggestedFirstAction,
    };
  });

  // Deterministic tie-breaking: score desc, dueAt asc (missing last), estimatedMinutes asc (missing last), id asc
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const dueA = a.task.dueAt ? Date.parse(a.task.dueAt) : Number.POSITIVE_INFINITY;
    const dueB = b.task.dueAt ? Date.parse(b.task.dueAt) : Number.POSITIVE_INFINITY;
    if (dueA !== dueB) return dueA - dueB;
    const durA = a.task.estimatedMinutes ?? Number.POSITIVE_INFINITY;
    const durB = b.task.estimatedMinutes ?? Number.POSITIVE_INFINITY;
    if (durA !== durB) return durA - durB;
    return a.task.id.localeCompare(b.task.id);
  });

  const [recommended, ...rest] = scored;
  const alternatives = rest.slice(0, maxAlternatives);

  return {
    recommended,
    alternatives,
    message: recommended.explanation,
    calendarComplete: true,
    calendarWarning: null,
  };
}
