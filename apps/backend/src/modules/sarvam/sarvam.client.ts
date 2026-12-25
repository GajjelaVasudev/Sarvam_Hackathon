import { z } from 'zod';
import { logger } from '../../utils/logger.js';
import { classifyHttpError, SarvamError, type ProviderErrorPayload } from './sarvam.errors.js';
import type {
  SarvamChatCompletionRequest,
  SarvamClientOptions,
  SarvamNormalizedCompletion,
} from './sarvam.types.js';

const sarvamUsageSchema = z.object({
  prompt_tokens: z.number().int().nonnegative(),
  completion_tokens: z.number().int().nonnegative(),
  total_tokens: z.number().int().nonnegative(),
  prompt_tokens_details: z
    .object({
      cached_tokens: z.number().int().nonnegative().optional(),
    })
    .passthrough()
    .optional(),
  completion_tokens_details: z
    .object({
      reasoning_tokens: z.number().int().nonnegative().optional(),
    })
    .passthrough()
    .optional(),
});

const sarvamProviderErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().optional(),
    message: z.string().optional(),
    request_id: z.string().optional(),
  }),
});

const sarvamRawResponseSchema = z.object({
  id: z.string().min(1),
  model: z.string().min(1),
  choices: z
    .array(
      z.object({
        index: z.number().int().nonnegative().optional(),
        message: z.object({
          role: z.string().optional(),
          content: z.string().nullable(),
          reasoning_content: z.string().nullable().optional(),
          refusal: z.string().nullable().optional(),
        }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
  usage: sarvamUsageSchema.nullable().optional(),
});

const DEFAULT_BASE_URL = 'https://api.sarvam.ai/v2';
const DEFAULT_MODEL = 'sarvam-105b';
const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 300;

export class SarvamClient {
  private readonly apiKey: string;
  public readonly baseUrl: string;
  public readonly defaultModel: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SarvamClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.defaultModel = options.defaultModel ?? DEFAULT_MODEL;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  public get chatCompletionsUrl(): string {
    return `${this.baseUrl}/chat/completions`;
  }

  async createChatCompletion(
    request: SarvamChatCompletionRequest,
  ): Promise<SarvamNormalizedCompletion> {
    if (!this.apiKey) {
      throw new SarvamError({
        code: 'MISSING_API_KEY',
        message: 'SARVAM_API_KEY is not configured on the backend.',
        httpStatus: 503,
        retryable: false,
      });
    }

    const model = request.model ?? this.defaultModel;
    const body = JSON.stringify({
      model,
      messages: request.messages,
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.max_tokens !== undefined ? { max_tokens: request.max_tokens } : {}),
      ...(request.reasoning_effort !== undefined
        ? { reasoning_effort: request.reasoning_effort }
        : {}),
      ...(request.response_format !== undefined ? { response_format: request.response_format } : {}),
      stream: false,
    });

    const maxAttempts = this.maxRetries + 1;
    let lastError: SarvamError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchImpl(this.chatCompletionsUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-subscription-key': this.apiKey,
          },
          body,
          signal: controller.signal,
        });

        const latencyMs = Date.now() - startedAt;

        if (!response.ok) {
          const payload = await this.safeParseJson<ProviderErrorPayload>(response);
          const classified = classifyHttpError(response.status, payload);

          logger.warn('Sarvam API returned non-OK status', {
            model,
            attempt,
            providerStatus: response.status,
            errorCode: classified.code,
            providerRequestId: classified.providerRequestId,
            latencyMs,
          });

          if (classified.retryable && attempt < maxAttempts) {
            const retryAfterMs = this.parseRetryAfterMs(response.headers.get('retry-after'));
            const waitMs = retryAfterMs ?? this.backoffDelayMs(attempt);
            lastError = classified;
            await this.sleep(waitMs);
            continue;
          }

          throw classified;
        }

        const rawJson = await this.safeParseJson<unknown>(response);
        if (rawJson === null) {
          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message: 'Sarvam AI returned a non-JSON response.',
            httpStatus: 502,
            retryable: false,
          });
        }

        const embeddedError = sarvamProviderErrorEnvelopeSchema.safeParse(rawJson);
        if (embeddedError.success) {
          throw new SarvamError({
            code: 'PROVIDER_ERROR',
            message:
              embeddedError.data.error.message?.trim() ||
              'Sarvam AI returned an error response.',
            httpStatus: 502,
            providerStatus: response.status,
            providerRequestId: embeddedError.data.error.request_id,
            retryable: false,
          });
        }

        const parsed = sarvamRawResponseSchema.safeParse(rawJson);

        if (!parsed.success) {
          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message: 'Sarvam AI returned an unexpected response structure.',
            httpStatus: 502,
            retryable: false,
          });
        }

        const choice = parsed.data.choices[0];
        const content = choice.message.content;
        const reasoningContent = choice.message.reasoning_content ?? null;
        const finishReason = choice.finish_reason ?? null;

        if (content === null || content.trim().length === 0) {
          const reasoningTokens =
            parsed.data.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
          const message =
            finishReason === 'length'
              ? reasoningTokens > 0
                ? 'Sarvam AI returned empty content because reasoning tokens exhausted max_tokens.'
                : 'Sarvam AI returned empty content because the output hit max_tokens.'
              : 'Sarvam AI returned null or empty message content.';

          logger.warn('Sarvam API returned empty message content', {
            model: parsed.data.model,
            attempt,
            finishReason,
            reasoningTokens,
            usage: parsed.data.usage ?? null,
            latencyMs,
          });

          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message,
            httpStatus: 502,
            retryable: false,
          });
        }

        const result: SarvamNormalizedCompletion = {
          id: parsed.data.id,
          model: parsed.data.model,
          content,
          reasoningContent,
          finishReason,
          usage: parsed.data.usage ?? null,
          latencyMs,
        };

        logger.info('Sarvam API completion succeeded', {
          model: result.model,
          attempt,
          latencyMs,
          usage: result.usage,
        });

        return result;
      } catch (err) {
        if (err instanceof SarvamError) {
          throw err;
        }

        const latencyMs = Date.now() - startedAt;
        const isAbort = err instanceof Error && err.name === 'AbortError';

        const classified = isAbort
          ? new SarvamError({
              code: 'TIMEOUT',
              message: `Sarvam AI request timed out after ${this.timeoutMs}ms.`,
              httpStatus: 504,
              retryable: true,
              cause: err,
            })
          : new SarvamError({
              code: 'NETWORK_ERROR',
              message: 'Failed to reach Sarvam AI service due to a network error.',
              httpStatus: 502,
              retryable: true,
              cause: err,
            });

        logger.warn('Sarvam API request failed', {
          model,
          attempt,
          errorCode: classified.code,
          latencyMs,
        });

        if (classified.retryable && attempt < maxAttempts) {
          lastError = classified;
          await this.sleep(this.backoffDelayMs(attempt));
          continue;
        }

        throw classified;
      } finally {
        clearTimeout(timer);
      }
    }

    throw (
      lastError ??
      new SarvamError({
        code: 'PROVIDER_ERROR',
        message: 'Sarvam AI request failed after retries.',
        httpStatus: 502,
      })
    );
  }

  private async safeParseJson<T>(response: Response): Promise<T | null> {
    try {
      return (await response.json()) as T;
    } catch {
      return null;
    }
  }

  private parseRetryAfterMs(headerValue: string | null): number | null {
    if (!headerValue) return null;
    const seconds = Number(headerValue);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 10000);
    }
    return null;
  }

  private backoffDelayMs(attempt: number): number {
    return this.retryDelayMs * 2 ** (attempt - 1);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
