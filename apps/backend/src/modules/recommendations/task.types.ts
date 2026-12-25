import { z } from 'zod';
import {
  blockerCategorySchema,
  type BlockerCategory,
} from '../agent/agent.schemas.js';

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'PARKED', 'DONE'] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export interface TaskRecord {
  id: string;
  sessionId: string | null;
  title: string;
  description: string | null;
  estimatedMinutes: number | null;
  priority: TaskPriority;
  dueAt: string | null;
  status: TaskStatus;
  blocker: BlockerCategory | null;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
}

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Must be a valid ISO timestamp' })
  .nullable()
  .optional();

export const createTaskSchema = z.object({
  sessionId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, 'title is required').max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  estimatedMinutes: z.number().int().min(5).max(720).nullable().optional(),
  priority: taskPrioritySchema.optional().default('MEDIUM'),
  dueAt: optionalIsoDateSchema,
  status: taskStatusSchema.optional().default('TODO'),
  blocker: blockerCategorySchema.nullable().optional(),
  nextAction: z.string().trim().min(1).max(300).nullable().optional(),
});

export type CreateTaskRequest = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  estimatedMinutes: z.number().int().min(5).max(720).nullable().optional(),
  priority: taskPrioritySchema.optional(),
  dueAt: optionalIsoDateSchema,
  status: taskStatusSchema.optional(),
  blocker: blockerCategorySchema.nullable().optional(),
  nextAction: z.string().trim().min(1).max(300).nullable().optional(),
});

export type UpdateTaskRequest = z.infer<typeof updateTaskSchema>;

export const recommendationRequestSchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must use YYYY-MM-DD format')
    .optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  workingStart: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'workingStart must use HH:mm format')
    .optional()
    .default('09:00'),
  workingEnd: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'workingEnd must use HH:mm format')
    .optional()
    .default('21:00'),
  minMinutes: z.coerce.number().int().min(5).max(480).optional().default(15),
  bufferBefore: z.coerce.number().int().min(0).max(120).optional().default(5),
  bufferAfter: z.coerce.number().int().min(0).max(120).optional().default(5),
  currentBlocker: blockerCategorySchema.optional(),
  recentlyRecommendedIds: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  maxAlternatives: z.number().int().min(0).max(5).optional().default(3),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export type RecommendationRequest = z.infer<typeof recommendationRequestSchema>;

export const updateRecommendationOutcomeSchema = z.object({
  outcome: z.enum(['STARTED', 'DISMISSED', 'IGNORED']),
});

export type UpdateRecommendationOutcomeRequest = z.infer<
  typeof updateRecommendationOutcomeSchema
>;
