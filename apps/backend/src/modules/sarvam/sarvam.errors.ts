export type SarvamErrorCode =
  | 'MISSING_API_KEY'
  | 'AUTHENTICATION_ERROR'
  | 'INSUFFICIENT_CREDITS'
  | 'RATE_LIMIT_EXCEEDED'
  | 'PROVIDER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_MODEL_RESPONSE'
  | 'BAD_REQUEST';

export class SarvamError extends Error {
  public readonly code: SarvamErrorCode;
  public readonly httpStatus: number;
  public readonly providerStatus?: number;
  public readonly providerRequestId?: string;
  public readonly retryable: boolean;

  constructor(params: {
    code: SarvamErrorCode;
    message: string;
    httpStatus: number;
    providerStatus?: number;
    providerRequestId?: string;
    retryable?: boolean;
    cause?: unknown;
  }) {
    super(params.message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = 'SarvamError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.providerStatus = params.providerStatus;
    this.providerRequestId = params.providerRequestId;
    this.retryable = params.retryable ?? false;
  }
}

export interface ProviderErrorPayload {
  error?: {
    code?: string;
    message?: string;
    request_id?: string;
  };
}

export function classifyHttpError(
  status: number,
  payload: ProviderErrorPayload | null,
): SarvamError {
  const providerMessage = payload?.error?.message?.trim();
  const providerRequestId = payload?.error?.request_id;

  if (status === 401 || status === 403) {
    return new SarvamError({
      code: 'AUTHENTICATION_ERROR',
      message: providerMessage || 'Sarvam AI authentication failed. Check SARVAM_API_KEY and permissions.',
      httpStatus: 502,
      providerStatus: status,
      providerRequestId,
      retryable: false,
    });
  }

  if (status === 402) {
    return new SarvamError({
      code: 'INSUFFICIENT_CREDITS',
      message: providerMessage || 'Insufficient Sarvam AI credits to complete this request.',
      httpStatus: 402,
      providerStatus: status,
      providerRequestId,
      retryable: false,
    });
  }

  if (status === 429) {
    return new SarvamError({
      code: 'RATE_LIMIT_EXCEEDED',
      message: providerMessage || 'Sarvam AI rate limit exceeded. Please try again shortly.',
      httpStatus: 429,
      providerStatus: status,
      providerRequestId,
      retryable: true,
    });
  }

  if (status >= 400 && status < 500) {
    return new SarvamError({
      code: 'BAD_REQUEST',
      message: providerMessage || `Sarvam AI rejected the request (HTTP ${status}).`,
      httpStatus: 502,
      providerStatus: status,
      providerRequestId,
      retryable: false,
    });
  }

  return new SarvamError({
    code: 'PROVIDER_ERROR',
    message: providerMessage || `Sarvam AI service error (HTTP ${status}).`,
    httpStatus: 502,
    providerStatus: status,
    providerRequestId,
    retryable: status >= 500,
  });
}
