import type { DraftStatus } from './gmail.types.js';

export const ALLOWED_DRAFT_TRANSITIONS: Record<DraftStatus, readonly DraftStatus[]> = {
  DRAFT: ['DRAFT', 'APPROVED', 'SENDING'],
  APPROVED: ['DRAFT', 'SENDING'],
  SENDING: ['SENT', 'FAILED', 'SEND_UNKNOWN'],
  SEND_UNKNOWN: ['SENT', 'FAILED'],
  FAILED: ['DRAFT', 'APPROVED', 'SENDING'],
  SENT: [],
};

export const CLAIMABLE_DRAFT_STATUSES: readonly DraftStatus[] = ['DRAFT', 'APPROVED', 'FAILED'];

export function canTransitionDraft(from: DraftStatus, to: DraftStatus): boolean {
  return ALLOWED_DRAFT_TRANSITIONS[from].includes(to);
}

export function isEligibleForEdit(status: DraftStatus): boolean {
  return status === 'DRAFT' || status === 'APPROVED' || status === 'FAILED';
}
