import { SarvamError } from '../sarvam/sarvam.errors.js';
import type { SarvamService } from '../sarvam/sarvam.service.js';
import {
  BLOCKER_CATEGORIES,
  UNDERSTAND_JSON_SCHEMA,
  understandResultSchema,
  type UnderstandResult,
} from './agent.schemas.js';

const SYSTEM_PROMPT = `You are a concise, grounded assistant for a student Procrastination Execution Companion.
Your only job is to analyze the student's stated intention and return a strict JSON object with these exact keys:
- "task": concise summary of the task the student wants to make progress on.
- "blocker": one of ${BLOCKER_CATEGORIES.join(', ')}. Use "UNKNOWN" when there is not enough evidence to identify a specific blocker.
- "confidence": a number between 0 and 1 ONLY if you have a clear basis from the text, otherwise null. Never guess or fabricate certainty.
- "reason": brief explanation grounded strictly in what the student wrote.
- "clarificationNeeded": true if the intention or blocker is too ambiguous to act on, otherwise false.
- "clarificationQuestion": one short helpful question when clarificationNeeded is true, otherwise null.
- "suggestedFirstAction": one small, concrete first action the student can take now, or null if clarification is needed first.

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
  constructor(private readonly sarvamService: SarvamService) {}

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

    return validated.data;
  }
}
