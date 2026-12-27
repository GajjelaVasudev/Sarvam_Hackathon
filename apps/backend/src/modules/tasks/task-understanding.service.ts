import { z } from 'zod';
import {
  BLOCKER_CATEGORIES,
  blockerCategorySchema,
  type BlockerCategory,
} from '../agent/agent.schemas.js';
import {
  buildFallbackFirstAction,
  evaluateFirstAction,
} from '../agent/intervention.policy.js';
import {
  DEFAULT_CALENDAR_TIMEZONE,
  getLocalDateString,
  resolveTimeZone,
} from '../calendar/calendar.time.js';
import {
  TASK_PRIORITIES,
  taskPrioritySchema,
  type TaskPriority,
  type TaskRecord,
} from '../recommendations/task.types.js';
import type { TaskStore } from '../recommendations/task.store.js';
import { SarvamError } from '../sarvam/sarvam.errors.js';
import type { SarvamService } from '../sarvam/sarvam.service.js';
import type { SaarasService } from '../saaras/saaras.service.js';
import type { SaarasTranscribeInput } from '../saaras/saaras.types.js';

export const understandTaskTextSchema = z.object({
  text: z
    .string({ required_error: 'text is required' })
    .trim()
    .min(3, 'text must be at least 3 characters')
    .max(1500, 'text must not exceed 1500 characters'),
  timezone: z.string().trim().min(1).max(64).optional(),
});

export type UnderstandTaskTextRequest = z.infer<typeof understandTaskTextSchema>;

export const understandTaskVoiceSchema = z.object({
  audioBase64: z.string().trim().min(1, 'audioBase64 is required'),
  mimeType: z.string().trim().min(3).default('audio/wav'),
  filename: z.string().trim().min(1).max(120).default('task.wav'),
  languageCode: z.string().trim().min(2).max(20).optional(),
  mode: z
    .enum(['transcribe', 'translate', 'verbatim', 'translit', 'codemix'])
    .optional()
    .default('transcribe'),
  durationSeconds: z.number().positive().max(30).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});

export type UnderstandTaskVoiceRequest = z.infer<typeof understandTaskVoiceSchema>;

export const confirmTaskDraftSchema = z.object({
  sessionId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, 'title is required').max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  estimatedMinutes: z.number().int().min(5).max(720).nullable().optional(),
  priority: taskPrioritySchema.optional().default('MEDIUM'),
  dueAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'dueAt must be a valid ISO timestamp' })
    .nullable()
    .optional(),
  blocker: blockerCategorySchema.optional(),
  nextAction: z.string().trim().min(1).max(300).nullable().optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export type ConfirmTaskDraftRequest = z.infer<typeof confirmTaskDraftSchema>;

export const taskDraftOutputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(2000).nullable(),
  dueAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Must be a valid ISO timestamp' })
    .nullable(),
  estimatedMinutes: z.number().int().min(5).max(720).nullable(),
  priority: taskPrioritySchema,
  blocker: blockerCategorySchema,
  firstAction: z.string().trim().min(1).max(300).nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  uncertainties: z.array(z.string().trim().min(1).max(240)),
});

export type TaskDraft = z.infer<typeof taskDraftOutputSchema>;

export const TASK_DRAFT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'description',
    'dueAt',
    'estimatedMinutes',
    'priority',
    'blocker',
    'firstAction',
    'confidence',
    'uncertainties',
  ],
  properties: {
    title: { type: 'string' },
    description: { type: ['string', 'null'] },
    dueAt: { type: ['string', 'null'] },
    estimatedMinutes: { type: ['integer', 'null'], minimum: 5, maximum: 720 },
    priority: { type: 'string', enum: [...TASK_PRIORITIES] },
    blocker: { type: 'string', enum: [...BLOCKER_CATEGORIES] },
    firstAction: { type: ['string', 'null'] },
    confidence: { type: ['number', 'null'], minimum: 0, maximum: 1 },
    uncertainties: { type: 'array', items: { type: 'string' } },
  },
};

export interface TaskUnderstandingResult {
  source: 'text' | 'voice';
  persisted: false;
  timeZone: string;
  referenceDate: string;
  transcript: string | null;
  languageCode: string | null;
  draft: TaskDraft;
}

export interface ConfirmTaskDraftResult {
  task: TaskRecord;
  blocker: BlockerCategory | null;
  replayed: boolean;
}

function buildSystemPrompt(referenceDate: string, timeZone: string): string {
  return `You extract a structured student task draft from natural language.
Reference local date: ${referenceDate} (timezone: ${timeZone}).

Return strict JSON with exact keys:
- "title": concise task title.
- "description": brief extra context explicitly stated by the user, or null.
- "dueAt": ISO-8601 timestamp ONLY when an explicit date or "today"/"tomorrow" is clearly stated, interpreted relative to ${referenceDate} in ${timeZone}. Do NOT invent an exact clock time when none is given (if only a date like "tomorrow" or "next Monday" is given without a time, note "no exact time specified" in "uncertainties"). For vague ranges like "this weekend", "next week", "soon", or missing dates, return null and note it in "uncertainties".
- "estimatedMinutes": integer duration in minutes (5–720) ONLY when clearly stated (e.g., "two hours" = 120). Otherwise return null.
- "priority": one of ${TASK_PRIORITIES.join(', ')}. Default to "MEDIUM" when unclear. NEVER assign "CRITICAL" unless the user explicitly describes an immediate crisis or hard imminent deadline.
- "blocker": one of ${BLOCKER_CATEGORIES.join(', ')}. Use "OTHER" when evidence is insufficient.
- "firstAction": one small, concrete, verb-first action to start right away (tailored to the blocker: shrink step for OVERWHELM, clarify question for UNCERTAINTY, rough imperfect start for FEAR_PERFECTIONISM, remove distraction for DISTRACTION, tiny low-effort step for LOW_ENERGY, concrete short sprint for BOREDOM). No motivational phrases.
- "confidence": number between 0 and 1 if clearly supported, otherwise null.
- "uncertainties": array of short notes for missing or ambiguous details (e.g. deadline, duration).

Never invent task details, deadlines, or durations. Return JSON only.`;
}

function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new SarvamError({
      code: 'INVALID_MODEL_RESPONSE',
      message: 'Task understanding response was not valid JSON.',
      httpStatus: 502,
      retryable: false,
    });
  }
}

export class TaskUnderstandingService {
  constructor(
    private readonly sarvamService: SarvamService,
    private readonly saarasService: SaarasService,
    private readonly taskStore: TaskStore,
  ) {}

  async understandText(params: {
    text: string;
    timezone?: string;
    source?: 'text' | 'voice';
    transcript?: string | null;
    languageCode?: string | null;
    now?: Date;
  }): Promise<TaskUnderstandingResult> {
    const timeZone = resolveTimeZone(params.timezone, DEFAULT_CALENDAR_TIMEZONE);
    const now = params.now ?? new Date();
    const referenceDate = getLocalDateString(now, timeZone);

    const completion = await this.sarvamService.generateCompletion({
      messages: [
        { role: 'system', content: buildSystemPrompt(referenceDate, timeZone) },
        { role: 'user', content: params.text },
      ],
      temperature: 0.1,
      max_tokens: 550,
      reasoning_effort: 'none',
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'task_draft',
          strict: true,
          schema: TASK_DRAFT_JSON_SCHEMA,
        },
      },
    });

    const parsedJson = extractJsonObject(completion.content);
    const validated = taskDraftOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new SarvamError({
        code: 'INVALID_MODEL_RESPONSE',
        message: 'Task understanding response did not match the required schema.',
        httpStatus: 502,
        retryable: false,
      });
    }

    const draft = validated.data;
    const safeFirstAction =
      draft.firstAction && evaluateFirstAction(draft.firstAction).valid
        ? draft.firstAction
        : buildFallbackFirstAction(draft.blocker, draft.title);

    return {
      source: params.source ?? 'text',
      persisted: false,
      timeZone,
      referenceDate,
      transcript: params.transcript ?? null,
      languageCode: params.languageCode ?? null,
      draft: {
        ...draft,
        firstAction: safeFirstAction,
      },
    };
  }

  async understandVoice(
    input: SaarasTranscribeInput & { timezone?: string; now?: Date },
  ): Promise<TaskUnderstandingResult> {
    const transcription = await this.saarasService.transcribeAudio({
      audioBuffer: input.audioBuffer,
      mimeType: input.mimeType,
      filename: input.filename,
      languageCode: input.languageCode,
      mode: input.mode,
      durationSeconds: input.durationSeconds,
    });

    if (!transcription.transcript || transcription.transcript.trim().length < 3) {
      throw new SarvamError({
        code: 'INVALID_MODEL_RESPONSE',
        message: 'Transcribed audio was too short or empty to understand a task.',
        httpStatus: 422,
        retryable: false,
      });
    }

    // Feed transcript into the EXACT same text understanding pipeline
    return this.understandText({
      text: transcription.transcript,
      timezone: input.timezone,
      source: 'voice',
      transcript: transcription.transcript,
      languageCode: transcription.languageCode,
      now: input.now,
    });
  }

  confirmDraft(input: ConfirmTaskDraftRequest): ConfirmTaskDraftResult {
    if (input.idempotencyKey) {
      const existing = this.taskStore.findByConfirmIdempotencyKey(input.idempotencyKey);
      if (existing) {
        return {
          task: existing,
          blocker: existing.blocker ?? input.blocker ?? null,
          replayed: true,
        };
      }
    }

    const task = this.taskStore.create(
      {
        sessionId: input.sessionId ?? null,
        title: input.title,
        description: input.description ?? null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        priority: input.priority as TaskPriority,
        dueAt: input.dueAt ?? null,
        status: 'TODO',
        blocker: input.blocker ?? null,
        nextAction: input.nextAction ?? null,
      },
      input.idempotencyKey,
    );

    return {
      task,
      blocker: task.blocker,
      replayed: false,
    };
  }
}
