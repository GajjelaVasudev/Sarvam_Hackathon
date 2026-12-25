import { z } from 'zod';
import { logger } from '../../utils/logger.js';
import {
  classifyHttpError,
  SarvamError,
  type ProviderErrorPayload,
} from '../sarvam/sarvam.errors.js';
import {
  BULBUL_MAX_TEXT_LENGTH,
  CODEC_CONTENT_TYPE,
  type BulbulAudioCodec,
  type BulbulClientOptions,
  type BulbulSynthesisResult,
  type BulbulSynthesizeRequest,
} from './bulbul.types.js';

const bulbulRawResponseSchema = z.object({
  request_id: z.string().nullable().optional(),
  audios: z.array(z.string().min(1)).min(1),
});

const DEFAULT_REST_BASE_URL = 'https://api.sarvam.ai';
const DEFAULT_BULBUL_MODEL = 'bulbul:v3';
const DEFAULT_SPEAKER = 'shubh';
const DEFAULT_LANGUAGE = 'en-IN';
const DEFAULT_TIMEOUT_MS = 25000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_RETRY_DELAY_MS = 300;

export class BulbulClient {
  private readonly apiKey: string;
  public readonly baseUrl: string;
  public readonly defaultModel: string;
  public readonly defaultSpeaker: string;
  public readonly defaultLanguage: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: BulbulClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_REST_BASE_URL).replace(/\/+$/, '');
    this.defaultModel = options.defaultModel ?? DEFAULT_BULBUL_MODEL;
    this.defaultSpeaker = options.defaultSpeaker ?? DEFAULT_SPEAKER;
    this.defaultLanguage = options.defaultLanguage ?? DEFAULT_LANGUAGE;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  public get endpointUrl(): string {
    return `${this.baseUrl}/text-to-speech`;
  }

  async synthesize(request: BulbulSynthesizeRequest): Promise<BulbulSynthesisResult> {
    if (!this.apiKey) {
      throw new SarvamError({
        code: 'MISSING_API_KEY',
        message: 'SARVAM_API_KEY is not configured on the backend.',
        httpStatus: 503,
        retryable: false,
      });
    }

    const text = request.text.trim();
    if (!text) {
      throw new SarvamError({
        code: 'BAD_REQUEST',
        message: 'Text for speech synthesis must not be empty.',
        httpStatus: 400,
        retryable: false,
      });
    }

    if (text.length > BULBUL_MAX_TEXT_LENGTH) {
      throw new SarvamError({
        code: 'BAD_REQUEST',
        message: `Text exceeds the maximum length of ${BULBUL_MAX_TEXT_LENGTH} characters.`,
        httpStatus: 400,
        retryable: false,
      });
    }

    const languageCode = request.targetLanguageCode ?? this.defaultLanguage;
    const speaker = request.speaker ?? this.defaultSpeaker;
    const codec: BulbulAudioCodec = request.codec ?? 'mp3';
    const sampleRate = request.sampleRate ?? 22050;

    const body = JSON.stringify({
      text,
      target_language_code: languageCode,
      speaker,
      model: this.defaultModel,
      output_audio_codec: codec,
      speech_sample_rate: sampleRate,
    });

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

          logger.warn('Bulbul TTS returned non-OK status', {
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
            message: 'Bulbul returned a non-JSON response.',
            httpStatus: 502,
            retryable: false,
          });
        }

        const parsed = bulbulRawResponseSchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new SarvamError({
            code: 'INVALID_MODEL_RESPONSE',
            message: 'Bulbul returned an unexpected response structure.',
            httpStatus: 502,
            retryable: false,
          });
        }

        // Never log raw text or audio bytes; log only metadata for credit/latency tracking
        logger.info('Bulbul TTS succeeded', {
          model: this.defaultModel,
          attempt,
          charCount: text.length,
          languageCode,
          speaker,
          codec,
          latencyMs,
        });

        return {
          requestId: parsed.data.request_id ?? null,
          audioBase64: parsed.data.audios[0],
          codec,
          contentType: CODEC_CONTENT_TYPE[codec],
          sampleRate,
          languageCode,
          speaker,
          model: this.defaultModel,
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
              message: `Bulbul TTS request timed out after ${this.timeoutMs}ms.`,
              httpStatus: 504,
              retryable: true,
              cause: err,
            })
          : new SarvamError({
              code: 'NETWORK_ERROR',
              message: 'Failed to reach Bulbul TTS service due to a network error.',
              httpStatus: 502,
              retryable: true,
              cause: err,
            });

        logger.warn('Bulbul TTS request failed', {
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
        message: 'Bulbul TTS request failed after retries.',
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
