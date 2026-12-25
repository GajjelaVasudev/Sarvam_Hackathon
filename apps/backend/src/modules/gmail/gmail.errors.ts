export type GmailErrorCode =
  | 'GMAIL_NOT_CONFIGURED'
  | 'GMAIL_NOT_CONNECTED'
  | 'OAUTH_INVALID_STATE'
  | 'OAUTH_TOKEN_REVOKED'
  | 'GMAIL_AUTH_ERROR'
  | 'GMAIL_RATE_LIMIT'
  | 'GMAIL_PROVIDER_ERROR'
  | 'APPROVAL_REQUIRED'
  | 'DUPLICATE_SEND'
  | 'SEND_IN_PROGRESS'
  | 'SEND_OUTCOME_UNKNOWN'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'INVALID_DRAFT_STATE'
  | 'DRAFT_NOT_FOUND'
  | 'EMAIL_NOT_FOUND'
  | 'SEND_VERIFICATION_FAILED'
  | 'BAD_REQUEST'
  | 'TIMEOUT'
  | 'NETWORK_ERROR';

export class GmailError extends Error {
  public readonly code: GmailErrorCode;
  public readonly httpStatus: number;
  public readonly providerStatus?: number;

  constructor(params: {
    code: GmailErrorCode;
    message: string;
    httpStatus: number;
    providerStatus?: number;
    cause?: unknown;
  }) {
    super(params.message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = 'GmailError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.providerStatus = params.providerStatus;
  }
}
