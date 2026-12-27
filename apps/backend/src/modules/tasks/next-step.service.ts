import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { TaskStepsStore, type TaskStepRecord } from '../recommendations/task-steps.store.js';
import { TaskNotFoundError, TaskStore } from '../recommendations/task.store.js';
import { SarvamError } from '../sarvam/sarvam.errors.js';
import type { SarvamService } from '../sarvam/sarvam.service.js';

export const generateNextStepRequestSchema = z.object({
  sessionId: z.string().trim().min(1).optional(),
  workSummary: z.string().trim().min(1).max(2000).optional(),
  completedStepId: z.string().trim().min(1).optional(),
  remainingWork: z.string().trim().min(1).max(1000).optional(),
  clarificationAnswer: z.string().trim().min(1).max(1000).optional(),
  forceGenerate: z.boolean().optional().default(false),
  idempotencyKey: z.string().trim().min(1).max(160).optional(),
});

export type GenerateNextStepRequest = z.infer<typeof generateNextStepRequestSchema>;

const modelNextStepResponseSchema = z.object({
  status: z.enum(['NEXT_STEP', 'NEEDS_CLARIFICATION']),
  stepTitle: z.string().trim().min(1).max(200).nullable().optional(),
  actionDescription: z.string().trim().min(1).max(1000).nullable().optional(),
  expectedOutcome: z.string().trim().min(1).max(500).nullable().optional(),
  suggestedMinutes: z.number().int().min(5).max(180).nullable().optional(),
  reason: z.string().trim().min(1).max(500).nullable().optional(),
  clarificationQuestion: z.string().trim().min(1).max(300).nullable().optional(),
});

export interface GenerateNextStepResult {
  taskId: string;
  reused: boolean;
  source: 'idempotency' | 'existing_step' | 'sarvam';
  needsClarification: boolean;
  clarificationQuestion: string | null;
  step: TaskStepRecord | null;
}

interface ProgressSummaryRow {
  summary: string;
  remaining_work: string | null;
  next_action: string | null;
  recorded_at: string;
}

function normalizeStepTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const VAGUE_TITLES = new Set([
  'continue working',
  'continue studying',
  'keep working',
  'keep going',
  'work on task',
  'do more',
  'study more',
  'next step',
]);

/**
 * Generates and persists the next distinct working target under the SAME parent task.
 *
 * Guarantees:
 * - Reuses an existing unfinished step unless `forceGenerate` is true (saves Sarvam credits).
 * - Deduplicates repeated requests via `idempotencyKey`.
 * - Rejects repeating any already-completed step title or vague non-actions.
 * - Never invents progress or completes the parent task when Sarvam fails or context is insufficient.
 */
export class NextStepService {
  private readonly taskStore: TaskStore;
  private readonly stepsStore: TaskStepsStore;

  constructor(
    private readonly db: DatabaseSync,
    private readonly sarvamService: SarvamService,
  ) {
    this.taskStore = new TaskStore(db);
    this.stepsStore = new TaskStepsStore(db);
  }

  async generateNextStep(
    taskId: string,
    input: GenerateNextStepRequest,
  ): Promise<GenerateNextStepResult> {
    const task = this.taskStore.get(taskId);
    if (!task) {
      throw new TaskNotFoundError(taskId);
    }

    // 1. Idempotent retry check (never calls Sarvam twice for the same key)
    if (input.idempotencyKey) {
      const existingByKey = this.stepsStore.findByGenerationKey(input.idempotencyKey);
      if (existingByKey && existingByKey.taskId === taskId) {
        return {
          taskId,
          reused: true,
          source: 'idempotency',
          needsClarification: false,
          clarificationQuestion: null,
          step: existingByKey,
        };
      }
    }

    // 2. Reuse existing unfinished step when present (saves credits & preserves sequence)
    if (!input.forceGenerate) {
      const existingUnfinished = this.stepsStore.getNextUnfinished(taskId);
      if (existingUnfinished) {
        return {
          taskId,
          reused: true,
          source: 'existing_step',
          needsClarification: false,
          clarificationQuestion: null,
          step: existingUnfinished,
        };
      }
    }

    // 3. Gather full real context from DB
    const allSteps = this.stepsStore.listByTask(taskId);
    const completedSteps = allSteps.filter((s) => s.isCompleted);
    const unfinishedSteps = allSteps.filter((s) => !s.isCompleted);

    const progressRows = this.db
      .prepare(
        `SELECT sp.summary, sp.remaining_work, sp.next_action, sp.recorded_at
         FROM session_progress sp
         INNER JOIN sessions s ON s.id = sp.session_id
         WHERE s.task_id = ?
         ORDER BY sp.recorded_at DESC, sp.id DESC
         LIMIT 6`,
      )
      .all(taskId) as unknown as ProgressSummaryRow[];

    const meaningfulProgress = progressRows.filter(
      (p) => p.summary.trim().length > 0 && p.summary.trim().toLowerCase() !== 'session completed',
    );

    const latestWorkSummary =
      input.workSummary?.trim() || meaningfulProgress[0]?.summary?.trim() || '';

    const systemPrompt = [
      'You are Unstuck, a calm procrastination execution companion for students.',
      'Your job is to propose the SINGLE NEXT DISTINCT working target under the SAME parent task.',
      'Rules:',
      '1. Ground the next step directly in what the user ALREADY accomplished and recorded.',
      '2. NEVER repeat or lightly rephrase any already-completed step.',
      '3. NEVER output vague steps like "continue studying", "keep working", or "do more".',
      '4. Make the step concrete, specific, and finishable in one focused session (typically 15–30 minutes).',
      '5. If the user gave insufficient context to determine the next logical step (for example, they finished "list 5 topics" without saying what the topics are), set status="NEEDS_CLARIFICATION" and ask ONE focused question. Do NOT invent topics or results.',
      '6. Return ONLY valid JSON matching the exact schema:',
      '{',
      '  "status": "NEXT_STEP" | "NEEDS_CLARIFICATION",',
      '  "stepTitle": string | null,',
      '  "actionDescription": string | null,',
      '  "expectedOutcome": string | null,',
      '  "suggestedMinutes": number | null,',
      '  "reason": string | null,',
      '  "clarificationQuestion": string | null',
      '}',
    ].join('\n');

    const userPayload = JSON.stringify(
      {
        parentTask: {
          title: task.title,
          description: task.description,
          blocker: task.blocker,
          previousNextAction: task.nextAction,
        },
        completedSteps: completedSteps.map((s) => ({
          title: s.title,
          actionDescription: s.actionDescription,
        })),
        unfinishedSteps: unfinishedSteps.map((s) => ({
          title: s.title,
          status: s.status,
        })),
        latestWorkSummary: latestWorkSummary || null,
        remainingWork: input.remainingWork ?? meaningfulProgress[0]?.remaining_work ?? null,
        clarificationAnswer: input.clarificationAnswer ?? null,
        recentProgress: meaningfulProgress.map((p) => p.summary),
      },
      null,
      2,
    );

    const completion = await this.sarvamService.generateCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPayload },
      ],
      max_tokens: 700,
      temperature: 0.2,
      reasoning_effort: 'none',
    });

    const rawText = completion.content.trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new SarvamError({
        code: 'INVALID_MODEL_RESPONSE',
        message: 'Sarvam AI did not return a valid JSON next-step response.',
        httpStatus: 502,
        retryable: false,
      });
    }

    let decoded: unknown;
    try {
      decoded = JSON.parse(jsonMatch[0]);
    } catch {
      throw new SarvamError({
        code: 'INVALID_MODEL_RESPONSE',
        message: 'Sarvam AI returned malformed JSON for next-step generation.',
        httpStatus: 502,
        retryable: false,
      });
    }

    const validated = modelNextStepResponseSchema.safeParse(decoded);
    if (!validated.success) {
      throw new SarvamError({
        code: 'INVALID_MODEL_RESPONSE',
        message: 'Sarvam AI next-step response did not match the expected schema.',
        httpStatus: 502,
        retryable: false,
      });
    }
    const parsed = validated.data;

    if (parsed.status === 'NEEDS_CLARIFICATION' || !parsed.stepTitle) {
      return {
        taskId,
        reused: false,
        source: 'sarvam',
        needsClarification: true,
        clarificationQuestion:
          parsed.clarificationQuestion ??
          'What did you finish or find in the last session so I can pick the right next step?',
        step: null,
      };
    }

    // 4. Deterministic anti-repetition & vagueness guardrails
    const candidateNorm = normalizeStepTitle(parsed.stepTitle);
    const completedNorms = new Set(completedSteps.map((s) => normalizeStepTitle(s.title)));
    if (completedNorms.has(candidateNorm) || VAGUE_TITLES.has(candidateNorm)) {
      return {
        taskId,
        reused: false,
        source: 'sarvam',
        needsClarification: true,
        clarificationQuestion:
          'What specific part or topic from your last session would you like to tackle next?',
        step: null,
      };
    }

    // 5. Persist atomically under the SAME parent task (never marks parent DONE!)
    const createdStep = this.stepsStore.create(taskId, {
      title: parsed.stepTitle,
      actionDescription: parsed.actionDescription ?? null,
      expectedOutcome: parsed.expectedOutcome ?? null,
      suggestedMinutes: parsed.suggestedMinutes ?? 25,
      reason: parsed.reason ?? null,
      sourceSessionId: input.sessionId ?? null,
      generationIdempotencyKey: input.idempotencyKey ?? null,
      status: 'TODO',
    });

    if (task.status !== 'DONE') {
      this.taskStore.update(taskId, { nextAction: createdStep.title });
    }

    return {
      taskId,
      reused: false,
      source: 'sarvam',
      needsClarification: false,
      clarificationQuestion: null,
      step: createdStep,
    };
  }
}
