import { z } from 'zod';

export const BLOCKER_CATEGORIES = [
  'OVERWHELM',
  'UNCERTAINTY',
  'FEAR_PERFECTIONISM',
  'BOREDOM',
  'LOW_ENERGY',
  'DISTRACTION',
  'UNKNOWN',
] as const;

export const blockerCategorySchema = z.enum(BLOCKER_CATEGORIES);
export type BlockerCategory = z.infer<typeof blockerCategorySchema>;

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
