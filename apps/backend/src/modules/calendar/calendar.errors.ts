export type CalendarErrorCode =
  | 'CALENDAR_NOT_CONFIGURED'
  | 'CALENDAR_NOT_CONNECTED'
  | 'CALENDAR_OAUTH_INVALID_STATE'
  | 'CALENDAR_OAUTH_TOKEN_REVOKED'
  | 'CALENDAR_AUTH_ERROR'
  | 'CALENDAR_RATE_LIMIT'
  | 'CALENDAR_PROVIDER_ERROR'
  | 'BAD_REQUEST'
  | 'TIMEOUT'
  | 'NETWORK_ERROR';

export class CalendarError extends Error {
  public readonly code: CalendarErrorCode;
  public readonly httpStatus: number;
  public readonly providerStatus?: number;

  constructor(params: {
    code: CalendarErrorCode;
    message: string;
    httpStatus: number;
    providerStatus?: number;
    cause?: unknown;
  }) {
    super(params.message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = 'CalendarError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.providerStatus = params.providerStatus;
  }
}
