import { SarvamError } from '../sarvam/sarvam.errors.js';
import type { SarvamService } from '../sarvam/sarvam.service.js';
import {
  BLOCKER_CATEGORIES,
  UNDERSTAND_JSON_SCHEMA,
  understandResultSchema,
  type BlockerCategory,
  type ExecutionSession,
  type UnderstandResult,
} from './agent.schemas.js';
import {
  buildFallbackFirstAction,
  evaluateFirstAction,
  selectIntervention,
  shouldAskClarification,
} from './intervention.policy.js';
import { InMemorySessionStore, type SessionRepository } from './session.store.js';

const SYSTEM_PROMPT = `You are a concise, grounded assistant for a student Procrastination Execution Companion.
Analyze the student's stated intention and return a strict JSON object with these exact keys:
- "task": concise summary of the task the student wants to make progress on.
- "blocker": one of ${BLOCKER_CATEGORIES.join(', ')}. Use "OTHER" when evidence is insufficient or does not fit the specific categories. Never force a wrong blocker.
- "confidence": a number between 0 and 1 ONLY if clearly supported by the text, otherwise null. Never fabricate certainty.
- "reason": brief evidence grounded strictly in what the student wrote.
- "clarificationNeeded": true if the intention or blocker is too ambiguous to choose a confident intervention, otherwise false.
- "clarificationQuestion": at most one short, helpful question when clarificationNeeded is true, otherwise null.
- "suggestedFirstAction": one small, concrete first action that starts with a clear verb, names a specific object, is immediately achievable, needs minimal prep, and avoids generic motivational phrases. Null only if clarification is required first.

Return JSON only. Do not include markdown fences, commentary, or extra keys.`;

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    return JSON.parse(withoutFences);
  } catch {
    throw new SarvamError({
      code: 'INVALID_MODEL_RESPONSE',
      message: 'Model response was not valid JSON.',
      httpStatus: 502,
      retryable: false,
    });
  }
}

export class AgentService {
  constructor(
    private readonly sarvamService: SarvamService,
    private readonly sessionStore: SessionRepository = new InMemorySessionStore(),
  ) {}

  async understandIntention(intention: string): Promise<UnderstandResult> {
    const completion = await this.sarvamService.generateCompletion({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: intention },
      ],
      temperature: 0.1,
      max_tokens: 512,
      reasoning_effort: 'none',
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'understand_intention',
          strict: true,
          schema: UNDERSTAND_JSON_SCHEMA,
        },
      },
    });

    const parsedJson = extractJsonObject(completion.content);
    const validated = understandResultSchema.safeParse(parsedJson);

    if (!validated.success) {
      throw new SarvamError({
        code: 'INVALID_MODEL_RESPONSE',
        message: 'Model response did not match the required output schema.',
        httpStatus: 502,
        retryable: false,
      });
    }

    const result = validated.data;

    // Ensure any returned first action satisfies our deterministic quality guardrails
    if (result.suggestedFirstAction) {
      const check = evaluateFirstAction(result.suggestedFirstAction);
      if (!check.valid) {
        return {
          ...result,
          suggestedFirstAction: buildFallbackFirstAction(result.blocker, result.task),
        };
      }
    }

    return result;
  }

  async createSession(params: {
    intention: string;
    source: 'text' | 'voice';
    detectedLanguageCode?: string | null;
    autoUnderstand?: boolean;
  }): Promise<ExecutionSession> {
    const session = this.sessionStore.create({
      originalIntention: params.intention,
      source: params.source,
      detectedLanguageCode: params.detectedLanguageCode,
    });

    if (params.autoUnderstand === false) {
      return session;
    }

    return this.analyzeSession(session.id, params.intention);
  }

  async analyzeSession(sessionId: string, text?: string): Promise<ExecutionSession> {
    const current = this.sessionStore.require(sessionId);
    if (current.state !== 'UNDERSTANDING') {
      this.sessionStore.transition(sessionId, 'UNDERSTANDING');
    }

    const promptText = text ?? current.originalIntention;

    let understanding: UnderstandResult;
    try {
      understanding = await this.understandIntention(promptText);
    } catch (err) {
      // Graceful deterministic fallback only for transient provider issues so students are not blocked
      if (err instanceof SarvamError && err.code !== 'MISSING_API_KEY') {
        const fallbackBlocker: BlockerCategory = 'OTHER';
        const intervention = selectIntervention(fallbackBlocker);
        const firstAction = buildFallbackFirstAction(fallbackBlocker, current.originalIntention);
        this.sessionStore.update(sessionId, {
          task: current.originalIntention,
          blocker: fallbackBlocker,
          confidence: null,
          reason: 'Fallback action offered because AI analysis was temporarily unavailable.',
          clarificationNeeded: false,
          clarificationQuestion: null,
          intervention,
          firstAction,
          nextAction: firstAction,
        });
        return this.sessionStore.transition(sessionId, 'ACTION_OFFERED');
      }
      throw err;
    }

    const askClarification = shouldAskClarification({
      clarificationNeeded: understanding.clarificationNeeded,
      clarificationQuestion: understanding.clarificationQuestion,
      clarificationAskedCount: current.clarificationAskedCount,
      blocker: understanding.blocker,
      confidence: understanding.confidence,
    });

    const intervention = selectIntervention(understanding.blocker);
    const candidateAction =
      understanding.suggestedFirstAction && evaluateFirstAction(understanding.suggestedFirstAction).valid
        ? understanding.suggestedFirstAction
        : buildFallbackFirstAction(understanding.blocker, understanding.task);

    this.sessionStore.update(sessionId, {
      task: understanding.task,
      blocker: understanding.blocker,
      confidence: understanding.confidence,
      reason: understanding.reason,
      clarificationNeeded: askClarification,
      clarificationQuestion: askClarification ? understanding.clarificationQuestion : null,
      clarificationAskedCount: current.clarificationAskedCount + (askClarification ? 1 : 0),
      intervention,
      firstAction: candidateAction,
      nextAction: candidateAction,
    });

    return this.sessionStore.transition(
      sessionId,
      askClarification ? 'CLARIFYING' : 'ACTION_OFFERED',
    );
  }

  getSession(sessionId: string): ExecutionSession {
    return this.sessionStore.require(sessionId);
  }

  listSessions(): ExecutionSession[] {
    return this.sessionStore.list();
  }

  async answerClarification(
    sessionId: string,
    answer: string,
    blocker?: BlockerCategory,
  ): Promise<ExecutionSession> {
    const current = this.sessionStore.require(sessionId);
    if (blocker) {
      return this.correctBlocker(sessionId, blocker, answer);
    }

    const combined = `${current.originalIntention}\nClarification: ${answer}`;
    return this.analyzeSession(sessionId, combined);
  }

  correctBlocker(
    sessionId: string,
    newBlocker: BlockerCategory,
    note?: string,
    customFirstAction?: string,
  ): ExecutionSession {
    const current = this.sessionStore.require(sessionId);
    const previousBlocker: BlockerCategory = current.blocker ?? 'OTHER';

    this.sessionStore.recordBlockerCorrection(sessionId, previousBlocker, newBlocker, note ?? null);
    const intervention = selectIntervention(newBlocker);
    const firstAction =
      customFirstAction && evaluateFirstAction(customFirstAction).valid
        ? customFirstAction.trim()
        : buildFallbackFirstAction(newBlocker, current.task ?? current.originalIntention);

    this.sessionStore.update(sessionId, {
      clarificationNeeded: false,
      clarificationQuestion: null,
      intervention,
      firstAction,
      nextAction: firstAction,
    });

    if (current.state === 'CLARIFYING' || current.state === 'CAPTURED' || current.state === 'UNDERSTANDING') {
      return this.sessionStore.transition(sessionId, 'ACTION_OFFERED');
    }

    return this.sessionStore.require(sessionId);
  }

  startWorking(sessionId: string): ExecutionSession {
    return this.sessionStore.transition(sessionId, 'WORKING');
  }

  recordProgress(
    sessionId: string,
    summary: string,
    nextAction?: string,
    idempotencyKey?: string,
  ): ExecutionSession {
    const current = this.sessionStore.require(sessionId);
    if (current.state === 'ACTION_OFFERED' || current.state === 'CLARIFYING') {
      this.sessionStore.transition(sessionId, 'WORKING');
    }
    const { duplicate } = this.sessionStore.addProgress(
      sessionId,
      {
        summary,
        recordedAt: new Date().toISOString(),
      },
      idempotencyKey,
    );
    if (nextAction) {
      this.sessionStore.update(sessionId, { nextAction });
    }
    const latest = this.sessionStore.require(sessionId);
    if (latest.state === 'CHECKING') {
      return latest;
    }
    if (duplicate && latest.state === 'WORKING') {
      return latest;
    }
    return this.sessionStore.transition(sessionId, 'CHECKING');
  }

  completeSession(sessionId: string, summary?: string): ExecutionSession {
    if (summary) {
      this.sessionStore.addProgress(sessionId, {
        summary,
        recordedAt: new Date().toISOString(),
      });
    }
    this.sessionStore.update(sessionId, { nextAction: null });
    return this.sessionStore.transition(sessionId, 'DONE');
  }

  parkSession(sessionId: string, reason?: string, nextAction?: string): ExecutionSession {
    const current = this.sessionStore.require(sessionId);
    this.sessionStore.update(sessionId, {
      parkReason: reason ?? null,
      nextAction: nextAction ?? current.nextAction ?? current.firstAction,
    });
    return this.sessionStore.transition(sessionId, 'PARKED');
  }

  resumeSession(sessionId: string): ExecutionSession {
    const current = this.sessionStore.require(sessionId);
    if (current.state !== 'PARKED') {
      return this.sessionStore.transition(sessionId, 'ACTION_OFFERED');
    }
    this.sessionStore.update(sessionId, { parkReason: null });
    return this.sessionStore.transition(sessionId, 'ACTION_OFFERED');
  }
}
