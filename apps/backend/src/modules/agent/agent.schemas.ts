import { z } from 'zod';

export const BLOCKER_CATEGORIES = [
  'OVERWHELM',
  'UNCERTAINTY',
  'FEAR_PERFECTIONISM',
  'BOREDOM',
  'LOW_ENERGY',
  'DISTRACTION',
  'OTHER',
] as const;

export const blockerCategorySchema = z.enum(BLOCKER_CATEGORIES);
export type BlockerCategory = z.infer<typeof blockerCategorySchema>;

export const SESSION_STATES = [
  'CAPTURED',
  'UNDERSTANDING',
  'CLARIFYING',
  'ACTION_OFFERED',
  'WORKING',
  'CHECKING',
  'DONE',
  'PARKED',
] as const;

export const sessionStateSchema = z.enum(SESSION_STATES);
export type SessionState = z.infer<typeof sessionStateSchema>;

export const understandRequestSchema = z.object({
  intention: z
    .string({ required_error: 'intention is required' })
    .trim()
    .min(3, 'intention must be at least 3 characters')
    .max(1000, 'intention must not exceed 1000 characters'),
});

export type UnderstandRequest = z.infer<typeof understandRequestSchema>;

export const understandResultSchema = z.object({
  task: z.string().trim().min(1),
  blocker: blockerCategorySchema,
  confidence: z.number().min(0).max(1).nullable(),
  reason: z.string().trim().min(1),
  clarificationNeeded: z.boolean(),
  clarificationQuestion: z.string().trim().min(1).nullable(),
  suggestedFirstAction: z.string().trim().min(1).nullable(),
});

export type UnderstandResult = z.infer<typeof understandResultSchema>;

export const UNDERSTAND_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'task',
    'blocker',
    'confidence',
    'reason',
    'clarificationNeeded',
    'clarificationQuestion',
    'suggestedFirstAction',
  ],
  properties: {
    task: { type: 'string' },
    blocker: { type: 'string', enum: [...BLOCKER_CATEGORIES] },
    confidence: { type: ['number', 'null'], minimum: 0, maximum: 1 },
    reason: { type: 'string' },
    clarificationNeeded: { type: 'boolean' },
    clarificationQuestion: { type: ['string', 'null'] },
    suggestedFirstAction: { type: ['string', 'null'] },
  },
};

export interface InterventionPlan {
  strategy: string;
  label: string;
  rationale: string;
  promptHint: string;
  defaultDurationMinutes: number;
  allowSkipClarification: boolean;
}

export interface BlockerCorrectionRecord {
  fromBlocker: BlockerCategory;
  toBlocker: BlockerCategory;
  note: string | null;
  correctedAt: string;
}

export interface ProgressEntry {
  summary: string;
  recordedAt: string;
}

export interface ExecutionSession {
  id: string;
  state: SessionState;
  originalIntention: string;
  source: 'text' | 'voice';
  detectedLanguageCode: string | null;
  task: string | null;
  blocker: BlockerCategory | null;
  confidence: number | null;
  reason: string | null;
  clarificationNeeded: boolean;
  clarificationQuestion: string | null;
  clarificationAskedCount: number;
  blockerCorrections: BlockerCorrectionRecord[];
  intervention: InterventionPlan | null;
  firstAction: string | null;
  completedWork: ProgressEntry[];
  nextAction: string | null;
  parkReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export const createSessionRequestSchema = z.object({
  intention: understandRequestSchema.shape.intention,
  source: z.enum(['text', 'voice']).optional().default('text'),
  detectedLanguageCode: z.string().trim().min(2).max(20).nullable().optional().default(null),
  autoUnderstand: z.boolean().optional().default(true),
});

export const correctBlockerRequestSchema = z.object({
  blocker: blockerCategorySchema,
  note: z.string().trim().min(1).max(500).optional(),
  customFirstAction: z.string().trim().min(3).max(240).optional(),
});

export const clarifyResponseSchema = z.object({
  answer: z.string().trim().min(1).max(1000),
  blocker: blockerCategorySchema.optional(),
});

export const recordProgressSchema = z.object({
  summary: z.string().trim().min(2).max(500),
  nextAction: z.string().trim().min(2).max(240).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const parkSessionSchema = z.object({
  reason: z.string().trim().min(1).max(300).optional(),
  nextAction: z.string().trim().min(2).max(240).optional(),
});

export const completeSessionSchema = z.object({
  summary: z.string().trim().min(2).max(500).optional(),
});

export const speakSessionSchema = z.object({
  targetLanguageCode: z.string().trim().min(2).max(15).optional(),
  speaker: z.string().trim().min(1).max(80).optional(),
});
