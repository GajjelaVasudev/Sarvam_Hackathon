import type { SessionState } from './agent.schemas.js';

export const ALLOWED_TRANSITIONS: Record<SessionState, readonly SessionState[]> = {
  CAPTURED: ['UNDERSTANDING', 'ACTION_OFFERED', 'PARKED'],
  UNDERSTANDING: ['CLARIFYING', 'ACTION_OFFERED', 'PARKED'],
  CLARIFYING: ['ACTION_OFFERED', 'UNDERSTANDING', 'WORKING', 'PARKED'],
  ACTION_OFFERED: ['WORKING', 'CLARIFYING', 'PARKED'],
  WORKING: ['CHECKING', 'PARKED', 'DONE'],
  CHECKING: ['DONE', 'WORKING', 'PARKED'],
  DONE: ['WORKING'],
  PARKED: ['ACTION_OFFERED', 'WORKING', 'UNDERSTANDING'],
};

export class InvalidStateTransitionError extends Error {
  public readonly from: SessionState;
  public readonly to: SessionState;

  constructor(from: SessionState, to: SessionState) {
    super(`Invalid session state transition from ${from} to ${to}.`);
    this.name = 'InvalidStateTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransition(from: SessionState, to: SessionState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: SessionState, to: SessionState): void {
  if (!canTransition(from, to)) {
    throw new InvalidStateTransitionError(from, to);
  }
}
