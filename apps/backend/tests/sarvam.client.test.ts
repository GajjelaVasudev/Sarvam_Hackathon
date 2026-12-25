import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamError } from '../src/modules/sarvam/sarvam.errors.js';
import { sanitizeForLog } from '../src/utils/logger.js';

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

describe('SarvamClient', () => {
  it('sends api-subscription-key header and normalizes a successful completion', async () => {
    let capturedUrl = '';
    let capturedKey = '';

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const headers = new Headers(init?.headers);
      capturedKey = headers.get('api-subscription-key') ?? '';
      return jsonResponse(200, {
        id: 'req-123',
        object: 'chat.completion',
        model: 'sarvam-105b',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'OK' },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 2,
          total_tokens: 12,
        },
      });
    };

    const client = new SarvamClient({
      apiKey: 'sk_test_secret_123456',
      maxRetries: 0,
      fetchImpl: mockFetch,
    });

    const result = await client.createChatCompletion({
      messages: [{ role: 'user', content: 'ping' }],
    });

    assert.equal(capturedUrl, 'https://api.sarvam.ai/v2/chat/completions');
    assert.equal(capturedKey, 'sk_test_secret_123456');
    assert.equal(result.model, 'sarvam-105b');
    assert.equal(result.content, 'OK');
    assert.equal(result.finishReason, 'stop');
    assert.deepEqual(result.usage, {
      prompt_tokens: 10,
      completion_tokens: 2,
      total_tokens: 12,
    });
  });

  it('throws MISSING_API_KEY when API key is empty', async () => {
    const client = new SarvamClient({
      apiKey: '',
      maxRetries: 0,
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'MISSING_API_KEY');
        assert.equal(err.httpStatus, 503);
        return true;
      },
    );
  });

  it('classifies 401 as AUTHENTICATION_ERROR without retrying', async () => {
    let calls = 0;
    const client = new SarvamClient({
      apiKey: 'sk_invalid_123456',
      maxRetries: 2,
      retryDelayMs: 1,
      fetchImpl: async () => {
        calls++;
        return jsonResponse(401, {
          error: { code: 'invalid_api_key_error', message: 'Invalid API key' },
        });
      },
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'AUTHENTICATION_ERROR');
        assert.equal(err.providerStatus, 401);
        return true;
      },
    );
    assert.equal(calls, 1);
  });

  it('classifies 402 as INSUFFICIENT_CREDITS without retrying', async () => {
    let calls = 0;
    const client = new SarvamClient({
      apiKey: 'sk_valid_123456',
      maxRetries: 2,
      retryDelayMs: 1,
      fetchImpl: async () => {
        calls++;
        return jsonResponse(402, {
          error: { code: 'insufficient_quota_error', message: 'Wallet empty' },
        });
      },
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'INSUFFICIENT_CREDITS');
        assert.equal(err.httpStatus, 402);
        return true;
      },
    );
    assert.equal(calls, 1);
  });

  it('classifies 429 as RATE_LIMIT_EXCEEDED and retries within limit', async () => {
    let calls = 0;
    const client = new SarvamClient({
      apiKey: 'sk_valid_123456',
      maxRetries: 1,
      retryDelayMs: 1,
      fetchImpl: async () => {
        calls++;
        return jsonResponse(
          429,
          { error: { code: 'rate_limit_exceeded_error', message: 'Too many requests' } },
          { 'retry-after': '0' },
        );
      },
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'RATE_LIMIT_EXCEEDED');
        assert.equal(err.httpStatus, 429);
        return true;
      },
    );
    assert.equal(calls, 2);
  });

  it('classifies AbortError timeout as TIMEOUT', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_valid_123456',
      timeoutMs: 30,
      maxRetries: 0,
      fetchImpl: async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'slow' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'TIMEOUT');
        assert.equal(err.httpStatus, 504);
        return true;
      },
    );
  });

  it('redacts sensitive headers and sk_ keys in logs', () => {
    const sanitized = sanitizeForLog({
      'api-subscription-key': 'sk_super_secret_key_999',
      note: 'Leak sk_another_secret_value here',
    }) as Record<string, string>;

    assert.equal(sanitized['api-subscription-key'], '[REDACTED]');
    assert.equal(sanitized.note, 'Leak sk_[REDACTED] here');
  });

  it('forwards reasoning_effort and normalizes reasoning_content and token details', async () => {
    let capturedBody: Record<string, unknown> = {};
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async (_input, init) => {
        capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonResponse(200, {
          id: 'req-json',
          object: 'chat.completion',
          model: 'sarvam-105b',
          choices: [
            {
              index: 0,
              message: {
                role: 'assistant',
                content: '{"task":"Study","blocker":"OVERWHELM"}',
                reasoning_content: null,
                refusal: null,
              },
              finish_reason: 'stop',
            },
          ],
          usage: {
            prompt_tokens: 40,
            completion_tokens: 20,
            total_tokens: 60,
            prompt_tokens_details: { cached_tokens: 0 },
            completion_tokens_details: { reasoning_tokens: 0 },
          },
        });
      },
    });

    const result = await client.createChatCompletion({
      messages: [{ role: 'user', content: 'Analyze' }],
      reasoning_effort: 'none',
      response_format: { type: 'json_object' },
    });

    assert.equal(capturedBody.reasoning_effort, 'none');
    assert.equal(result.content, '{"task":"Study","blocker":"OVERWHELM"}');
    assert.equal(result.reasoningContent, null);
    assert.equal(result.usage?.completion_tokens_details?.reasoning_tokens, 0);
  });

  it('fails clearly when content is null and reasoning tokens exhaust max_tokens', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () =>
        jsonResponse(200, {
          id: 'req-trunc',
          object: 'chat.completion',
          model: 'sarvam-105b',
          choices: [
            {
              index: 0,
              message: {
                role: 'assistant',
                content: null,
                reasoning_content: 'Thinking about the prompt...',
                refusal: null,
              },
              finish_reason: 'length',
            },
          ],
          usage: {
            prompt_tokens: 14,
            completion_tokens: 16,
            total_tokens: 30,
            completion_tokens_details: { reasoning_tokens: 15 },
          },
        }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'INVALID_MODEL_RESPONSE');
        assert.match(err.message, /reasoning tokens exhausted max_tokens/i);
        return true;
      },
    );
  });

  it('rejects empty or whitespace-only content', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () =>
        jsonResponse(200, {
          id: 'req-empty',
          object: 'chat.completion',
          model: 'sarvam-105b',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: '   ' },
              finish_reason: 'stop',
            },
          ],
        }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'INVALID_MODEL_RESPONSE');
        assert.match(err.message, /null or empty/i);
        return true;
      },
    );
  });

  it('rejects missing choices array', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () =>
        jsonResponse(200, {
          id: 'req-no-choices',
          object: 'chat.completion',
          model: 'sarvam-105b',
        }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'INVALID_MODEL_RESPONSE');
        return true;
      },
    );
  });

  it('classifies provider error envelope inside HTTP 200 as PROVIDER_ERROR', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () =>
        jsonResponse(200, {
          error: {
            code: 'internal_server_error',
            message: 'Upstream model failure',
            request_id: 'err-req-1',
          },
        }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'PROVIDER_ERROR');
        assert.equal(err.providerRequestId, 'err-req-1');
        assert.match(err.message, /Upstream model failure/);
        return true;
      },
    );
  });

  it('rejects non-JSON HTTP 200 response with clear message', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () =>
        new Response('<html>gateway error</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'INVALID_MODEL_RESPONSE');
        assert.match(err.message, /non-JSON/i);
        return true;
      },
    );
  });

  it('rejects unexpected JSON response shape', async () => {
    const client = new SarvamClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () => jsonResponse(200, { unexpected: true }),
    });

    await assert.rejects(
      () => client.createChatCompletion({ messages: [{ role: 'user', content: 'hi' }] }),
      (err: unknown) => {
        assert.ok(err instanceof SarvamError);
        assert.equal(err.code, 'INVALID_MODEL_RESPONSE');
        assert.match(err.message, /unexpected response structure/i);
        return true;
      },
    );
  });
});
