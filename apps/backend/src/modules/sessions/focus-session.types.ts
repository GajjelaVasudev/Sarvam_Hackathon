import { z } from 'zod';
import type { BlockerCategory } from '../agent/agent.schemas.js';

export const FOCUS_SESSION_STATUSES = [
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'INTERRUPTED',
] as const;

export const focusSessionStatusSchema = z.enum(FOCUS_SESSION_STATUSES);
export type FocusSessionStatus = z.infer<typeof focusSessionStatusSchema>;

export interface FocusProgressEntry {
  summary: string;
  remainingWork: string | null;
  nextAction: string | null;
  notes: string | null;
  recordedAt: string;
}

export interface FocusSessionRecord {
  id: string;
  taskId: string | null;
  stepId: string | null;
  recommendationHistoryId: string | null;
  title: string;
  blocker: BlockerCategory | null;
  focusStatus: FocusSessionStatus;
  firstAction: string | null;
  nextAction: string | null;
  remainingWork: string | null;
  plannedMinutes: number | null;
  startedAt: string;
  lastResumedAt: string | null;
  pausedAt: string | null;
  interruptedAt: string | null;
  completedAt: string | null;
  interruptReason: string | null;
  activeSeconds: number;
  progress: FocusProgressEntry[];
  createdAt: string;
  updatedAt: string;
}

export const startFocusSessionSchema = z.object({
  taskId: z.string({ required_error: 'taskId is required' }).trim().min(1),
  stepId: z.string().trim().min(1).optional(),
  firstAction: z.string().trim().min(1).max(300).optional(),
  plannedMinutes: z.number().int().min(5).max(480).optional(),
  recommendationHistoryId: z.string().trim().min(1).optional(),
});

export type StartFocusSessionRequest = z.infer<typeof startFocusSessionSchema>;

export const focusProgressSchema = z.object({
  completed: z.string({ required_error: 'completed is required' }).trim().min(1).max(1000),
  remaining: z.string().trim().min(1).max(1000).optional(),
  nextAction: z.string().trim().min(1).max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export type FocusProgressRequest = z.infer<typeof focusProgressSchema>;

export const interruptFocusSessionSchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
  remaining: z.string().trim().min(1).max(1000).optional(),
  nextAction: z.string().trim().min(1).max(300).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export type InterruptFocusSessionRequest = z.infer<typeof interruptFocusSessionSchema>;

export const completeFocusSessionSchema = z.object({
  summary: z.string().trim().min(1).max(1000).optional(),
  remaining: z.string().trim().min(1).max(1000).optional(),
  nextAction: z.string().trim().min(1).max(300).optional(),
  completedStepId: z.string().trim().min(1).optional(),
  // Completing a focus session must NEVER silently complete the parent task.
  markTaskDone: z.boolean().optional().default(false),
  notes: z.string().trim().max(1000).optional(),
});

export type CompleteFocusSessionRequest = z.infer<typeof completeFocusSessionSchema>;
