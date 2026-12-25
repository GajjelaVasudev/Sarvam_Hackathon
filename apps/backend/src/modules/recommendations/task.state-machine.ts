import type { TaskStatus } from './task.types.js';

export const ALLOWED_TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  TODO: ['TODO', 'IN_PROGRESS', 'PARKED', 'DONE'],
  IN_PROGRESS: ['IN_PROGRESS', 'PARKED', 'DONE'],
  PARKED: ['PARKED', 'TODO', 'IN_PROGRESS', 'DONE'],
  DONE: ['DONE'],
};

export class InvalidTaskTransitionError extends Error {
  public readonly from: TaskStatus;
  public readonly to: TaskStatus;

  constructor(from: TaskStatus, to: TaskStatus) {
    super(`Invalid task status transition from ${from} to ${to}.`);
    this.name = 'InvalidTaskTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return ALLOWED_TASK_TRANSITIONS[from].includes(to);
}

export function assertTaskTransition(from: TaskStatus, to: TaskStatus): void {
  if (!canTransitionTask(from, to)) {
    throw new InvalidTaskTransitionError(from, to);
  }
}
