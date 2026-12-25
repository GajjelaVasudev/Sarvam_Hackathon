import type { FocusSessionStatus } from './focus-session.types.js';

export const ALLOWED_FOCUS_TRANSITIONS: Record<FocusSessionStatus, readonly FocusSessionStatus[]> = {
  ACTIVE: ['PAUSED', 'COMPLETED', 'INTERRUPTED'],
  PAUSED: ['ACTIVE', 'COMPLETED', 'INTERRUPTED'],
  INTERRUPTED: ['ACTIVE', 'COMPLETED'],
  COMPLETED: [],
};

export function canTransitionFocus(from: FocusSessionStatus, to: FocusSessionStatus): boolean {
  return ALLOWED_FOCUS_TRANSITIONS[from].includes(to);
}
