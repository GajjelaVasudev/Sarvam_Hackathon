import { z } from 'zod';
import { logger } from '../../utils/logger.js';
import {
  classifyHttpError,
  SarvamError,
  type ProviderErrorPayload,
} from '../sarvam/sarvam.errors.js';
import {
  SAARAS_MAX_DURATION_SECONDS,
  SAARAS_SUPPORTED_MIME_TYPES,
  type SaarasClientOptions,
  type SaarasTranscribeInput,
  type SaarasTranscriptionResult,
} from './saaras.types.js';

const saarasRawResponseSchema = z.object({
  request_id: z.string().nullable().optional(),
  transcript: z.string(),
  language_code: z.string().nullable().optional(),
  language_probability: z.number().min(0).max(1).nullable().optional(),
});

const DEFAULT_REST_BASE_URL = 'https://api.sarvam.ai';
const DEFAULT_SAARAS_MODEL = 'saaras:v4';
const DEFAULT_MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 25000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_RETRY_DELAY_MS = 300;

const SUPPORTED_MIME_SET = new Set<string>(SAARAS_SUPPORTED_MIME_TYPES);

function normalizeMimeType(mimeType: string): string {
  return mimeType.split(';')[0].trim().toLowerCase();
}

export class SaarasClient {
  private readonly apiKey: string;
  public readonly baseUrl: string;
  public readonly defaultModel: string;
  public readonly maxAudioBytes: number;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SaarasClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_REST_BASE_URL).replace(/\/+$/, '');
    this.defaultModel = options.defaultModel ?? DEFAULT_SAARAS_MODEL;
    this.maxAudioBytes = options.maxAudioBytes ?? DEFAULT_MAX_AUDIO_BYTES;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  public get endpointUrl(): string {
    return `${this.baseUrl}/speech-to-text`;
  }

  async transcribe(input: SaarasTranscribeInput): Promise<SaarasTranscriptionResult> {
    if (!this.apiKey) {
      throw new SarvamError({
        code: 'MISSING_API_KEY',
        message: 'SARVAM_API_KEY is not configured on the backend.',
        httpStatus: 503,
        retryable: false,
      });
    }

    if (!input.audioBuffer || input.audioBuffer.byteLength === 0) {
      throw new SarvamError({
        code: 'BAD_REQUEST',
        message: 'Audio payload is empty.',
        httpStatus: 400,
        retryable: false,
      });
    }

    if (input.audioBuffer.byteLength > this.maxAudioBytes) {
      throw new SarvamError({
        code: 'BAD_REQUEST',
        message: `Audio payload exceeds the maximum allowed size of ${this.maxAudioBytes} bytes.`,
        httpStatus: 413,
        retryable: false,
      });
    }

    const mimeType = normalizeMimeType(input.mimeType);
    if (!SUPPORTED_MIME_SET.has(mimeType)) {
      throw new SarvamError({
        code: 'BAD_REQUEST',
        message: `Unsupported audio format: ${mimeType}.`,
        httpStatus: 415,
        retryable: false,
      });
    }

    if (
      input.durationSeconds !== undefined &&
      input.durationSeconds > SAARAS_MAX_DURATION_SECONDS
    ) {
      throw new SarvamError({
        code: 'BAD_REQUEST',
        message: `Audio duration exceeds the ${SAARAS_MAX_DURATION_SECONDS}s REST limit.`,
        httpStatus: 400,
        retryable: false,
      });
    }

    const mode = input.mode ?? 'transcribe';
    const filename = input.filename?.trim() || 'audio.wav';
    const formData = new FormData();
    const audioBytes = Uint8Array.from(input.audioBuffer);
    formData.append('file', new Blob([audioBytes], { type: mimeType }), filename);
    formData.append('model', this.defaultModel);
    formData.append('mode', mode);
    if (input.languageCode && input.languageCode.trim().length > 0) {
      formData.append('language_code', input.languageCode.trim());
    }

    const maxAttempts = this.maxRetries + 1;
    let lastError: SarvamError | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchImpl(this.endpointUrl, {
          method: 'POST',
          headers: {
            'api-subscription-key': this.apiKey,
          },
          body: formData,
          signal: controller.signal,
        });

        const latencyMs = Date.now() - startedAt;

        if (!response.ok) {
          const payload = await this.safeParseJson<ProviderErrorPayload>(response);
          const classified = classifyHttpError(response.status, payload);

          logger.warn('Saaras STT returned non-OK status', {
            model: this.defaultModel,
            attempt,
            providerStatus: response.status,
            errorCode: classified.code,
            providerRequestId: classified.providerRequestId,
            latencyMs,
          });

          if (classified.retryable && attempt < maxAttempts) {
            lastError = classified;
            await this.sleep(this.retryDelayMs * 2 ** (attempt - 1));
            continue;
          }

          throw classified;
        }

        const rawJson = await this.safeParseJson<unknown>(response);
        if (rawJson === null) {
          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message: 'Saaras returned a non-JSON response.',
            httpStatus: 502,
            retryable: false,
          });
        }

        const parsed = saarasRawResponseSchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message: 'Saaras returned an unexpected response structure.',
            httpStatus: 502,
            retryable: false,
          });
        }

        const transcript = parsed.data.transcript.trim();
        if (!transcript) {
          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message: 'Saaras returned an empty transcript.',
            httpStatus: 502,
            retryable: false,
          });
        }

        // Never log raw audio or transcript text; log only metadata for credit/latency tracking
        logger.info('Saaras STT succeeded', {
          model: this.defaultModel,
          mode,
          attempt,
          bytes: input.audioBuffer.byteLength,
          languageCode: parsed.data.language_code ?? null,
          latencyMs,
        });

        return {
          requestId: parsed.data.request_id ?? null,
          transcript,
          languageCode: parsed.data.language_code ?? null,
          languageProbability: parsed.data.language_probability ?? null,
          model: this.defaultModel,
          mode,
          latencyMs,
        };
      } catch (err) {
        if (err instanceof SarvamError) {
          throw err;
        }

        const latencyMs = Date.now() - startedAt;
        const isAbort = err instanceof Error && err.name === 'AbortError';
        const classified = isAbort
          ? new SarvamError({
              code: 'TIMEOUT',
              message: `Saaras STT request timed out after ${this.timeoutMs}ms.`,
              httpStatus: 504,
              retryable: true,
              cause: err,
            })
          : new SarvamError({
              code: 'NETWORK_ERROR',
              message: 'Failed to reach Saaras STT service due to a network error.',
              httpStatus: 502,
              retryable: true,
              cause: err,
            });

        logger.warn('Saaras STT request failed', {
          model: this.defaultModel,
          attempt,
          errorCode: classified.code,
          latencyMs,
        });

        if (classified.retryable && attempt < maxAttempts) {
          lastError = classified;
          await this.sleep(this.retryDelayMs * 2 ** (attempt - 1));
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
        message: 'Saaras STT request failed after retries.',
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

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
