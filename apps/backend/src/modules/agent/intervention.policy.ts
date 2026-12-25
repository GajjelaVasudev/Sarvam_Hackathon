import type { BlockerCategory, InterventionPlan } from './agent.schemas.js';

/**
 * Deterministic blocker-specific intervention policy.
 * The LLM interprets the student's situation; backend code owns intervention selection,
 * clarification caps, and first-action quality guardrails.
 */
export const INTERVENTION_POLICY: Record<BlockerCategory, InterventionPlan> = {
  OVERWHELM: {
    strategy: 'MICRO_SLICE',
    label: 'Shrink to one tiny first slice',
    rationale: 'Break an overwhelming task into a single 2-minute concrete opening step.',
    promptHint: 'Pick one tiny visible piece of the task so the student ignores the whole scope.',
    defaultDurationMinutes: 5,
    allowSkipClarification: true,
  },
  UNCERTAINTY: {
    strategy: 'CLARIFY_BY_DRAFTING',
    label: 'Reduce ambiguity with a concrete draft',
    rationale: 'Start by writing down the exact question, outline, or missing fact instead of solving everything.',
    promptHint: 'Have the student list the 1-2 unclear items or sketch a rough outline.',
    defaultDurationMinutes: 5,
    allowSkipClarification: true,
  },
  FEAR_PERFECTIONISM: {
    strategy: 'UGLY_FIRST_DRAFT',
    label: 'Aim for an intentionally rough first pass',
    rationale: 'Lower stakes so the student produces something editable rather than chasing perfection.',
    promptHint: 'Frame the action as a disposable rough draft or placeholder bullet.',
    defaultDurationMinutes: 5,
    allowSkipClarification: true,
  },
  BOREDOM: {
    strategy: 'SHORT_TIMEBOX',
    label: 'Run a low-friction sprint',
    rationale: 'Pair a short fixed timebox with a clear finish line to create quick momentum.',
    promptHint: 'Focus on completing a small countable unit (one page, three items, one paragraph).',
    defaultDurationMinutes: 10,
    allowSkipClarification: true,
  },
  LOW_ENERGY: {
    strategy: 'LOW_FRICTION_PREP',
    label: 'Start with a low-effort setup step',
    rationale: 'Match the action to current energy so starting requires minimal cognitive effort.',
    promptHint: 'Suggest passive/light entry actions like skimming headings or opening the exact file.',
    defaultDurationMinutes: 3,
    allowSkipClarification: true,
  },
  DISTRACTION: {
    strategy: 'FRICTION_RESET',
    label: 'Clear one distraction and anchor on one target',
    rationale: 'Remove the main attention leak before taking one immediate step on the task.',
    promptHint: 'Combine closing one distracting tab/app with opening the exact work surface.',
    defaultDurationMinutes: 5,
    allowSkipClarification: true,
  },
  OTHER: {
    strategy: 'GENTLE_FIRST_STEP',
    label: 'Take a simple exploratory first step',
    rationale: 'When the blocker is unclear, offer a tiny reversible action without forcing a wrong label.',
    promptHint: 'Offer a neutral, immediately doable step on the stated task.',
    defaultDurationMinutes: 5,
    allowSkipClarification: true,
  },
};

export function selectIntervention(blocker: BlockerCategory): InterventionPlan {
  return INTERVENTION_POLICY[blocker];
}

const GENERIC_MOTIVATIONAL_PATTERNS = [
  /\bbelieve in yourself\b/i,
  /\byou got this\b/i,
  /\bjust do it\b/i,
  /\bstay positive\b/i,
  /\btry your best\b/i,
  /\byou can do it\b/i,
  /\bdon'?t worry\b/i,
];

const ACTION_VERBS = new Set([
  'open',
  'write',
  'list',
  'draft',
  'sketch',
  'outline',
  'skim',
  'read',
  'close',
  'silence',
  'put',
  'create',
  'add',
  'rename',
  'highlight',
  'bookmark',
  'review',
  'copy',
  'type',
  'pick',
  'choose',
  'set',
  'start',
  'mark',
  'flag',
  'collect',
  'gather',
  'send',
  'reply',
]);

export interface FirstActionCheck {
  valid: boolean;
  reasons: string[];
}

/**
 * Deterministic check that a proposed first action:
 * - starts with a clear verb
 * - has a specific object (at least 4 words)
 * - stays concise and immediately achievable
 * - avoids generic motivational language
 */
export function evaluateFirstAction(action: string | null | undefined): FirstActionCheck {
  if (!action || action.trim().length === 0) {
    return { valid: false, reasons: ['Action is empty.'] };
  }

  const trimmed = action.trim();
  const reasons: string[] = [];
  const words = trimmed.split(/\s+/);
  const firstWord = words[0].replace(/[^a-zA-Z]/g, '').toLowerCase();

  if (!ACTION_VERBS.has(firstWord)) {
    reasons.push('Action should start with a clear concrete verb.');
  }
  if (words.length < 4) {
    reasons.push('Action should name a specific object or target.');
  }
  if (trimmed.length > 220) {
    reasons.push('Action should be concise and immediately achievable.');
  }
  if (GENERIC_MOTIVATIONAL_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    reasons.push('Action should avoid generic motivational phrases.');
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}

export function buildFallbackFirstAction(blocker: BlockerCategory, task: string | null): string {
  const target = task?.trim() ? task.trim() : 'your task';

  switch (blocker) {
    case 'OVERWHELM':
      return `Write down the single smallest sub-step for ${target} on a blank line.`;
    case 'UNCERTAINTY':
      return `List the top one or two unanswered questions blocking ${target}.`;
    case 'FEAR_PERFECTIONISM':
      return `Type one intentionally rough placeholder sentence for ${target}.`;
    case 'BOREDOM':
      return `Set a 10-minute timer and finish just the first small item of ${target}.`;
    case 'LOW_ENERGY':
      return `Open the file or page for ${target} and skim only the first heading.`;
    case 'DISTRACTION':
      return `Close one distracting tab or app and open only what you need for ${target}.`;
    case 'OTHER':
    default:
      return `Open the workspace for ${target} and write one short note on where to begin.`;
  }
}

/**
 * Clarification policy:
 * Ask at most ONE useful clarification question per session.
 * Never block a student from starting.
 */
export function shouldAskClarification(params: {
  clarificationNeeded: boolean;
  clarificationQuestion: string | null;
  clarificationAskedCount: number;
  blocker: BlockerCategory;
  confidence: number | null;
}): boolean {
  if (params.clarificationAskedCount >= 1) {
    return false;
  }
  if (!params.clarificationQuestion) {
    return false;
  }
  if (params.clarificationNeeded) {
    return true;
  }
  return params.blocker === 'OTHER' && (params.confidence === null || params.confidence < 0.5);
}

export function formatSpokenCoachingText(params: {
  task: string | null;
  blocker: BlockerCategory | null;
  firstAction: string | null;
  clarificationQuestion: string | null;
  state: string;
}): string {
  if (params.state === 'CLARIFYING' && params.clarificationQuestion) {
    return `Before we jump in: ${params.clarificationQuestion}`;
  }

  if (params.firstAction) {
    const intro = params.blocker
      ? `Here is a quick first step for ${params.task ?? 'your task'}: `
      : 'Here is your next step: ';
    return `${intro}${params.firstAction}`;
  }

  return `Tell me what task you want to start and what is making it feel hard right now.`;
}
