import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { blockerCategorySchema, type BlockerCategory } from '../agent/agent.schemas.js';
import type { SarvamService } from '../sarvam/sarvam.service.js';
import { FocusSessionError } from './focus-session.errors.js';

export const requestStuckInterventionSchema = z.object({
  explanation: z.string().trim().min(1).max(1000).optional(),
  blocker: blockerCategorySchema.optional(),
  useAi: z.boolean().optional().default(true),
  avoidStrategy: z.string().trim().min(1).max(80).optional(),
});

export type RequestStuckInterventionInput = z.infer<typeof requestStuckInterventionSchema>;

export const recordInterventionOutcomeSchema = z.object({
  correctedBlocker: blockerCategorySchema.optional(),
  tried: z.boolean().optional(),
  helped: z.boolean().optional(),
  outcomeNotes: z.string().trim().max(1000).optional(),
});

export type RecordInterventionOutcomeInput = z.infer<typeof recordInterventionOutcomeSchema>;

export interface StuckInterventionRecord {
  id: string;
  sessionId: string;
  taskId: string | null;
  stepId: string | null;
  userExplanation: string | null;
  detectedBlocker: BlockerCategory;
  correctedBlocker: BlockerCategory | null;
  strategy: string;
  suggestedAction: string;
  expectedMinutes: number;
  clarificationQuestion: string | null;
  selectionReason: string | null;
  source: 'deterministic' | 'sarvam';
  tried: boolean | null;
  helped: boolean | null;
  outcomeNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface InterventionTemplate {
  strategy: string;
  expectedMinutes: number;
  action: (target: string) => string;
  question: string | null;
}

/**
 * Two distinct concrete strategies per blocker so the learning loop can
 * genuinely adapt away from approaches that did not help.
 */
export const BLOCKER_STRATEGY_VARIANTS: Record<BlockerCategory, [InterventionTemplate, InterventionTemplate]> = {
  OVERWHELM: [
    {
      strategy: 'TWO_MINUTE_SLICE',
      expectedMinutes: 2,
      action: (target) =>
        `Shrink "${target}" to one tiny 2-minute opening move: open the file or notes and write a single heading or first bullet point.`,
      question: null,
    },
    {
      strategy: 'SINGLE_CHECKLIST_ITEM',
      expectedMinutes: 5,
      action: (target) =>
        `Ignore everything else for 5 minutes and pick just one small item inside "${target}" to finish before checking the rest.`,
      question: null,
    },
  ],
  UNCERTAINTY: [
    {
      strategy: 'PINPOINT_UNKNOWN',
      expectedMinutes: 5,
      action: (target) =>
        `Write down the exact single question blocking you on "${target}", then find one concrete example before continuing.`,
      question: 'Which exact part of this step feels unclear right now?',
    },
    {
      strategy: 'ROUGH_EXAMPLE_FIRST',
      expectedMinutes: 5,
      action: (target) =>
        `Sketch one quick rough example for "${target}" from what you already know, then spot what needs checking.`,
      question: 'Can you guess even a partial example to start from?',
    },
  ],
  FEAR_PERFECTIONISM: [
    {
      strategy: 'ROUGH_FIVE_MINUTE_DRAFT',
      expectedMinutes: 5,
      action: (target) =>
        `Set a 5-minute timer and create a deliberately rough, imperfect first pass of "${target}". Do not edit until the timer stops.`,
      question: null,
    },
    {
      strategy: 'BAD_OUTLINE_SPRINT',
      expectedMinutes: 3,
      action: (target) =>
        `Spend 3 minutes writing only 3 plain bullet points for "${target}"—no full sentences or formatting allowed.`,
      question: null,
    },
  ],
  DISTRACTION: [
    {
      strategy: 'REMOVE_TRIGGER',
      expectedMinutes: 2,
      action: (target) =>
        `Close the distracting tab or put your phone face down in another spot, then do the very next line of "${target}".`,
      question: 'What is pulling your attention away right now?',
    },
    {
      strategy: 'VISUAL_ANCHOR',
      expectedMinutes: 3,
      action: (target) =>
        `Write "${target}" on a blank line right in front of you and finish one small sentence before switching tabs.`,
      question: null,
    },
  ],
  LOW_ENERGY: [
    {
      strategy: 'LOW_EFFORT_CHECKPOINT',
      expectedMinutes: 5,
      action: (target) =>
        `Pick the easiest low-effort part of "${target}"—just skim headings, highlight one key point, or copy a starter snippet for 5 minutes.`,
      question: null,
    },
    {
      strategy: 'READ_ONLY_WARMUP',
      expectedMinutes: 4,
      action: (target) =>
        `Just read the first short paragraph of "${target}" without taking notes yet, then stop or keep going.`,
      question: null,
    },
  ],
  BOREDOM: [
    {
      strategy: 'CONCRETE_CHALLENGE',
      expectedMinutes: 7,
      action: (target) =>
        `Turn "${target}" into a 7-minute sprint: write down 3 crisp takeaways or finish 1 specific question before stopping.`,
      question: null,
    },
    {
      strategy: 'TEACH_IT_IN_TWO_LINES',
      expectedMinutes: 4,
      action: (target) =>
        `Explain "${target}" in 2 simple lines as if texting a friend who missed class.`,
      question: null,
    },
  ],
  OTHER: [
    {
      strategy: 'IDENTIFY_REAL_FRICTION',
      expectedMinutes: 3,
      action: (target) =>
        `Note in one sentence what is getting in the way of "${target}", then choose the smallest concrete step you are willing to try next.`,
      question: 'What specifically is keeping you from moving forward on this step?',
    },
    {
      strategy: 'TWO_MINUTE_RESET',
      expectedMinutes: 2,
      action: (target) =>
        `Step back for 2 minutes, then return and write one tiny action you are willing to try on "${target}".`,
      question: null,
    },
  ],
};

// Backwards-compatible default map (primary strategy per blocker)
export const BLOCKER_INTERVENTION_LIBRARY: Record<BlockerCategory, InterventionTemplate> = {
  OVERWHELM: BLOCKER_STRATEGY_VARIANTS.OVERWHELM[0],
  UNCERTAINTY: BLOCKER_STRATEGY_VARIANTS.UNCERTAINTY[0],
  FEAR_PERFECTIONISM: BLOCKER_STRATEGY_VARIANTS.FEAR_PERFECTIONISM[0],
  DISTRACTION: BLOCKER_STRATEGY_VARIANTS.DISTRACTION[0],
  LOW_ENERGY: BLOCKER_STRATEGY_VARIANTS.LOW_ENERGY[0],
  BOREDOM: BLOCKER_STRATEGY_VARIANTS.BOREDOM[0],
  OTHER: BLOCKER_STRATEGY_VARIANTS.OTHER[0],
};

const modelInterventionSchema = z.object({
  detectedBlocker: blockerCategorySchema,
  suggestedAction: z.string().trim().min(5).max(400),
  expectedMinutes: z.number().int().min(1).max(30).optional().default(5),
  clarificationQuestion: z.string().trim().min(1).max(250).nullable().optional(),
});

interface SessionContextRow {
  id: string;
  task_id: string | null;
  step_id: string | null;
  task: string | null;
  original_intention: string;
  first_action: string | null;
  next_action: string | null;
  blocker: BlockerCategory | null;
}

interface InterventionRow {
  id: string;
  session_id: string;
  task_id: string | null;
  step_id: string | null;
  user_explanation: string | null;
  detected_blocker: BlockerCategory;
  corrected_blocker: BlockerCategory | null;
  strategy: string;
  suggested_action: string;
  expected_minutes: number;
  clarification_question: string | null;
  source: 'deterministic' | 'sarvam';
  tried: number | null;
  helped: number | null;
  outcome_notes: string | null;
  created_at: string;
  updated_at: string;
}

interface OutcomeAggregateRow {
  strategy: string;
  tried: number | null;
  helped: number | null;
}

export class InterventionService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sarvamService?: SarvamService,
  ) {}

  /**
   * Transparent deterministic outcome-weighted strategy selector.
   *
   * - Never treats missing feedback (`helped IS NULL`) as success.
   * - Weights verified outcomes (`tried = 1 AND helped = 1`) higher than unverified taps.
   * - Shifts away from strategies that previously did not help (`helped = 0`).
   * - Respects `avoidStrategy` when the user asks for a different approach.
   */
  selectBestStrategy(
    blocker: BlockerCategory,
    options?: { sessionId?: string; avoidStrategy?: string },
  ): { template: InterventionTemplate; selectionReason: string | null } {
    const variants = BLOCKER_STRATEGY_VARIANTS[blocker];
    const historyRows = this.db
      .prepare(
        `SELECT strategy, tried, helped
         FROM stuck_interventions
         WHERE COALESCE(corrected_blocker, detected_blocker) = ?
           AND helped IS NOT NULL
         ORDER BY created_at DESC
         LIMIT 25`,
      )
      .all(blocker) as unknown as OutcomeAggregateRow[];

    const scores = new Map<string, number>();
    const helpedCounts = new Map<string, number>();
    const notHelpedCounts = new Map<string, number>();

    for (const v of variants) {
      scores.set(v.strategy, 0);
      helpedCounts.set(v.strategy, 0);
      notHelpedCounts.set(v.strategy, 0);
    }

    for (const row of historyRows) {
      if (!scores.has(row.strategy)) continue;
      const current = scores.get(row.strategy) ?? 0;
      if (row.helped === 1) {
        const delta = row.tried === 1 ? 2 : 1;
        scores.set(row.strategy, current + delta);
        helpedCounts.set(row.strategy, (helpedCounts.get(row.strategy) ?? 0) + 1);
      } else if (row.helped === 0) {
        scores.set(row.strategy, current - 2);
        notHelpedCounts.set(row.strategy, (notHelpedCounts.get(row.strategy) ?? 0) + 1);
      }
    }

    // Penalize strategies explicitly avoided or unsuccessful in the current session
    if (options?.avoidStrategy && scores.has(options.avoidStrategy)) {
      scores.set(options.avoidStrategy, (scores.get(options.avoidStrategy) ?? 0) - 10);
    }
    if (options?.sessionId) {
      const sessionRows = this.db
        .prepare(
          `SELECT strategy, helped FROM stuck_interventions WHERE session_id = ? AND COALESCE(corrected_blocker, detected_blocker) = ?`,
        )
        .all(options.sessionId, blocker) as unknown as Array<{ strategy: string; helped: number | null }>;
      for (const sr of sessionRows) {
        if (sr.helped === 0 && scores.has(sr.strategy)) {
          scores.set(sr.strategy, (scores.get(sr.strategy) ?? 0) - 5);
        }
      }
    }

    const sorted = [...variants].sort((a, b) => (scores.get(b.strategy) ?? 0) - (scores.get(a.strategy) ?? 0));
    const chosen = sorted[0];
    const other = sorted[1];

    let selectionReason: string | null = null;
    if ((helpedCounts.get(chosen.strategy) ?? 0) > 0 && (scores.get(chosen.strategy) ?? 0) > 0) {
      selectionReason = 'Chosen because a similar approach helped you previously with this blocker.';
    } else if ((notHelpedCounts.get(other.strategy) ?? 0) > 0) {
      selectionReason = 'Trying a different approach since the previous one did not help.';
    } else if (options?.avoidStrategy) {
      selectionReason = 'Offering an alternative concrete action.';
    }

    return { template: chosen, selectionReason };
  }

  async createStuckIntervention(
    sessionId: string,
    input: RequestStuckInterventionInput,
  ): Promise<StuckInterventionRecord> {
    const session = this.db
      .prepare(
        'SELECT id, task_id, step_id, task, original_intention, first_action, next_action, blocker FROM sessions WHERE id = ? AND focus_status IS NOT NULL',
      )
      .get(sessionId) as unknown as SessionContextRow | undefined;

    if (!session) {
      throw new FocusSessionError({
        code: 'FOCUS_SESSION_NOT_FOUND',
        message: `Focus session not found: ${sessionId}`,
        httpStatus: 404,
      });
    }

    const stepRow = session.step_id
      ? (this.db
          .prepare('SELECT title FROM task_steps WHERE id = ?')
          .get(session.step_id) as unknown as { title: string } | undefined)
      : undefined;

    const target =
      stepRow?.title ||
      session.next_action ||
      session.first_action ||
      session.task ||
      session.original_intention;

    const fallbackBlocker: BlockerCategory = input.blocker ?? session.blocker ?? 'OTHER';
    const selected = this.selectBestStrategy(fallbackBlocker, {
      sessionId: session.id,
      avoidStrategy: input.avoidStrategy,
    });

    let detectedBlocker: BlockerCategory = fallbackBlocker;
    let strategy = selected.template.strategy;
    let suggestedAction = selected.template.action(target);
    let expectedMinutes = selected.template.expectedMinutes;
    let clarificationQuestion: string | null = selected.template.question;
    let selectionReason: string | null = selected.selectionReason;
    let source: 'deterministic' | 'sarvam' = 'deterministic';

    // Use Sarvam 105B when configured and user provides explanation (safe deterministic fallback)
    if (this.sarvamService && input.useAi !== false && input.explanation) {
      try {
        const prompt = [
          'You are Unstuck, a calm execution companion helping a student who is stuck mid-session.',
          'Do NOT give generic motivational quotes or pep talks.',
          'Give ONE concrete, immediate, practical action tailored to their exact task, step, blocker, and preferred strategy.',
          'Allowed blockers: OVERWHELM, UNCERTAINTY, FEAR_PERFECTIONISM, DISTRACTION, LOW_ENERGY, BOREDOM, OTHER.',
          'Return ONLY valid JSON:',
          '{"detectedBlocker":"...","suggestedAction":"...","expectedMinutes":5,"clarificationQuestion":null}',
        ].join('\n');

        const userCtx = JSON.stringify({
          parentTask: session.task ?? session.original_intention,
          currentStep: target,
          userSelectedBlocker: input.blocker ?? null,
          preferredStrategy: strategy,
          userExplanation: input.explanation,
        });

        const completion = await this.sarvamService.generateCompletion({
          messages: [
            { role: 'system', content: prompt },
            { role: 'user', content: userCtx },
          ],
          max_tokens: 300,
          temperature: 0.2,
          reasoning_effort: 'none',
        });

        const match = completion.content.trim().match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = modelInterventionSchema.safeParse(JSON.parse(match[0]));
          if (parsed.success) {
            detectedBlocker = input.blocker ?? parsed.data.detectedBlocker;
            if (detectedBlocker !== fallbackBlocker) {
              const reselected = this.selectBestStrategy(detectedBlocker, {
                sessionId: session.id,
                avoidStrategy: input.avoidStrategy,
              });
              strategy = reselected.template.strategy;
              selectionReason = reselected.selectionReason;
            }
            suggestedAction = parsed.data.suggestedAction;
            expectedMinutes = parsed.data.expectedMinutes;
            clarificationQuestion = parsed.data.clarificationQuestion ?? selected.template.question;
            source = 'sarvam';
          }
        }
      } catch {
        // Safe deterministic fallback — never lose the student's active session or progress!
      }
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO stuck_interventions (
          id, session_id, task_id, step_id, user_explanation,
          detected_blocker, corrected_blocker, strategy, suggested_action,
          expected_minutes, clarification_question, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        session.id,
        session.task_id,
        session.step_id,
        input.explanation ?? null,
        detectedBlocker,
        strategy,
        suggestedAction,
        expectedMinutes,
        clarificationQuestion,
        source,
        now,
        now,
      );

    if (input.blocker) {
      this.db
        .prepare('UPDATE sessions SET blocker = ?, updated_at = ? WHERE id = ?')
        .run(input.blocker, now, session.id);
    }

    return { ...this.getById(session.id, id)!, selectionReason };
  }

  recordOutcome(
    sessionId: string,
    interventionId: string,
    input: RecordInterventionOutcomeInput,
  ): StuckInterventionRecord {
    const existing = this.getById(sessionId, interventionId);
    if (!existing) {
      throw new FocusSessionError({
        code: 'FOCUS_SESSION_NOT_FOUND',
        message: `Intervention not found: ${interventionId}`,
        httpStatus: 404,
      });
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE stuck_interventions SET
          corrected_blocker = ?,
          tried = ?,
          helped = ?,
          outcome_notes = ?,
          updated_at = ?
        WHERE id = ? AND session_id = ?`,
      )
      .run(
        input.correctedBlocker !== undefined ? input.correctedBlocker : existing.correctedBlocker,
        input.tried !== undefined ? (input.tried ? 1 : 0) : existing.tried === null ? null : existing.tried ? 1 : 0,
        input.helped !== undefined ? (input.helped ? 1 : 0) : existing.helped === null ? null : existing.helped ? 1 : 0,
        input.outcomeNotes !== undefined ? input.outcomeNotes : existing.outcomeNotes,
        now,
        interventionId,
        sessionId,
      );

    if (input.correctedBlocker) {
      this.db
        .prepare('UPDATE sessions SET blocker = ?, updated_at = ? WHERE id = ?')
        .run(input.correctedBlocker, now, sessionId);
    }

    return this.getById(sessionId, interventionId)!;
  }

  listBySession(sessionId: string): StuckInterventionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM stuck_interventions WHERE session_id = ? ORDER BY created_at DESC, rowid DESC')
      .all(sessionId) as unknown as InterventionRow[];
    return rows.map((r) => this.mapRow(r));
  }

  private getById(sessionId: string, id: string): StuckInterventionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM stuck_interventions WHERE id = ? AND session_id = ?')
      .get(id, sessionId) as unknown as InterventionRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  private mapRow(row: InterventionRow): StuckInterventionRecord {
    return {
      id: row.id,
      sessionId: row.session_id,
      taskId: row.task_id,
      stepId: row.step_id,
      userExplanation: row.user_explanation,
      detectedBlocker: row.detected_blocker,
      correctedBlocker: row.corrected_blocker,
      strategy: row.strategy,
      suggestedAction: row.suggested_action,
      expectedMinutes: row.expected_minutes,
      clarificationQuestion: row.clarification_question,
      selectionReason: null,
      source: row.source,
      tried: row.tried === null ? null : row.tried === 1,
      helped: row.helped === null ? null : row.helped === 1,
      outcomeNotes: row.outcome_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
