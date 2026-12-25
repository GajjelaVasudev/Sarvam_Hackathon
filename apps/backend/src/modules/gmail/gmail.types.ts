import { z } from 'zod';

/**
 * Minimum Gmail scopes required for Phase 4:
 * - gmail.readonly: search and read relevant student emails
 * - gmail.compose: create, update, and explicitly approved send of drafts
 * - openid / email: display the connected Google account email only
 */
export const GMAIL_OAUTH_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
] as const;

export const searchEmailsSchema = z.object({
  query: z
    .string({ required_error: 'query is required' })
    .trim()
    .min(1, 'query must not be empty')
    .max(300, 'query must not exceed 300 characters'),
  maxResults: z.number().int().min(1).max(10).optional().default(5),
});

export type SearchEmailsRequest = z.infer<typeof searchEmailsSchema>;

export const createDraftSchema = z.object({
  sessionId: z.string().trim().min(1).optional(),
  to: z.string().trim().email('to must be a valid email address'),
  subject: z.string().trim().min(1, 'subject is required').max(200),
  body: z.string().trim().min(1, 'body is required').max(10000),
});

export type CreateDraftRequest = z.infer<typeof createDraftSchema>;

export const updateDraftSchema = z.object({
  to: z.string().trim().email('to must be a valid email address').optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().min(1).max(10000).optional(),
});

export type UpdateDraftRequest = z.infer<typeof updateDraftSchema>;

export const sendApprovedDraftSchema = z.object({
  approved: z.boolean({ required_error: 'Explicit approved boolean is required.' }),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export type SendApprovedDraftRequest = z.infer<typeof sendApprovedDraftSchema>;

export const extractedEmailInfoSchema = z.object({
  subject: z.string().trim().min(1),
  sender: z.string().trim().min(1),
  instructions: z.array(z.string().trim().min(1)),
  deadlines: z.array(z.string().trim().min(1)),
  requiredActions: z.array(z.string().trim().min(1)),
  evidence: z.array(z.string().trim().min(1)),
  sourceEmailId: z.string().trim().min(1),
});

export type ExtractedEmailInfo = z.infer<typeof extractedEmailInfoSchema>;

export const EXTRACTED_EMAIL_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'subject',
    'sender',
    'instructions',
    'deadlines',
    'requiredActions',
    'evidence',
    'sourceEmailId',
  ],
  properties: {
    subject: { type: 'string' },
    sender: { type: 'string' },
    instructions: { type: 'array', items: { type: 'string' } },
    deadlines: { type: 'array', items: { type: 'string' } },
    requiredActions: { type: 'array', items: { type: 'string' } },
    evidence: { type: 'array', items: { type: 'string' } },
    sourceEmailId: { type: 'string' },
  },
};

export interface GmailAttachmentMeta {
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string | null;
  subject: string;
  sender: string;
  date: string | null;
  snippet: string;
  labelIds: string[];
  attachments: GmailAttachmentMeta[];
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

export interface GmailConnectionStatus {
  configured: boolean;
  connected: boolean;
  status: 'not_configured' | 'disconnected' | 'connected' | 'revoked' | 'error';
  email: string | null;
  scopes: string[];
  expiresAt: string | null;
}

export type DraftStatus = 'DRAFT' | 'APPROVED' | 'SENDING' | 'SENT' | 'FAILED' | 'SEND_UNKNOWN';

export interface GmailDraftRecord {
  id: string;
  accountId: string;
  sessionId: string | null;
  gmailDraftId: string;
  gmailMessageId: string | null;
  recipient: string;
  subject: string;
  bodyPreview: string;
  contentHash: string | null;
  approvedContentHash: string | null;
  status: DraftStatus;
  approvedAt: string | null;
  sendAttemptId: string | null;
  sendStartedAt: string | null;
  sentAt: string | null;
  sentMessageId: string | null;
  sendIdempotencyKey: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  reconciledAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface GmailSendAttemptRecord {
  id: string;
  draftId: string;
  accountId: string;
  idempotencyKey: string | null;
  status: 'STARTED' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';
  startedAt: string;
  finishedAt: string | null;
  gmailMessageId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export type ReconciliationOutcome = 'SENT' | 'NOT_SENT' | 'STILL_UNKNOWN';

export interface ReconcileDraftResult {
  draft: GmailDraftRecord;
  outcome: ReconciliationOutcome;
  verified: boolean;
  reason: string;
}
