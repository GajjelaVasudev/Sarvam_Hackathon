import { SarvamClient } from './sarvam.client.js';
import { SarvamError } from './sarvam.errors.js';
import type {
  SarvamChatCompletionRequest,
  SarvamConnectivityResult,
  SarvamNormalizedCompletion,
} from './sarvam.types.js';

export class SarvamService {
  constructor(private readonly client: SarvamClient) {}

  async generateCompletion(
    request: SarvamChatCompletionRequest,
  ): Promise<SarvamNormalizedCompletion> {
    return this.client.createChatCompletion(request);
  }

  /**
   * Minimal token connectivity check to verify authentication and reachability.
   * Does not expose API keys or sensitive response headers.
   */
  async checkConnectivity(): Promise<SarvamConnectivityResult> {
    const startedAt = Date.now();
    try {
      const completion = await this.client.createChatCompletion({
        messages: [{ role: 'user', content: 'Reply with: OK' }],
        max_tokens: 32,
        temperature: 0,
        reasoning_effort: 'none',
      });

      return {
        ok: true,
        model: completion.model,
        endpoint: this.client.chatCompletionsUrl,
        latencyMs: completion.latencyMs,
        usage: completion.usage,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      if (err instanceof SarvamError) {
        return {
          ok: false,
          model: this.client.defaultModel,
          endpoint: this.client.chatCompletionsUrl,
          latencyMs,
          error: {
            code: err.code,
            message: err.message,
          },
        };
      }

      return {
        ok: false,
        model: this.client.defaultModel,
        endpoint: this.client.chatCompletionsUrl,
        latencyMs,
        error: {
          code: 'PROVIDER_ERROR',
          message: 'Sarvam AI connectivity check failed unexpectedly.',
        },
      };
    }
  }
}
