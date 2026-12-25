import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { BulbulClient } from '../src/modules/bulbul/bulbul.client.js';
import { BulbulService } from '../src/modules/bulbul/bulbul.service.js';
import { SaarasClient } from '../src/modules/saaras/saaras.client.js';
import { SaarasService } from '../src/modules/saaras/saaras.service.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamError } from '../src/modules/sarvam/sarvam.errors.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('SaarasClient (STT)', () => {
  it('transcribes valid audio via multipart/form-data', async () => {
    let capturedUrl = '';
    let capturedKey = '';
    let capturedBodyIsFormData = false;

    const client = new SaarasClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async (input, init) => {
        capturedUrl = String(input);
        capturedKey = new Headers(init?.headers).get('api-subscription-key') ?? '';
        capturedBodyIsFormData = init?.body instanceof FormData;
        return jsonRes(200, {
          request_id: 'saaras-req-1',
          transcript: 'I keep putting off my chemistry lab report.',
          language_code: 'en-IN',
          language_probability: 0.96,
        });
      },
    });

    const result = await client.transcribe({
      audioBuffer: Buffer.from('fake-wav-bytes'),
      mimeType: 'audio/wav',
      filename: 'intention.wav',
    });

    assert.equal(capturedUrl, 'https://api.sarvam.ai/speech-to-text');
    assert.equal(capturedKey, 'sk_test_123456');
    assert.equal(capturedBodyIsFormData, true);
    assert.equal(result.transcript, 'I keep putting off my chemistry lab report.');
    assert.equal(result.languageCode, 'en-IN');
    assert.equal(result.model, 'saaras:v4');
  });

  it('rejects empty audio, unsupported format, and oversized audio', async () => {
    const client = new SaarasClient({ apiKey: 'sk_test_123456', maxAudioBytes: 10 });

    await assert.rejects(
      () => client.transcribe({ audioBuffer: Buffer.alloc(0), mimeType: 'audio/wav' }),
      (err: unknown) => err instanceof SarvamError && err.code === 'BAD_REQUEST',
    );

    await assert.rejects(
      () => client.transcribe({ audioBuffer: Buffer.from('1234'), mimeType: 'image/png' }),
      (err: unknown) => err instanceof SarvamError && err.httpStatus === 415,
    );

    await assert.rejects(
      () => client.transcribe({ audioBuffer: Buffer.alloc(20), mimeType: 'audio/wav' }),
      (err: unknown) => err instanceof SarvamError && err.httpStatus === 413,
    );

    await assert.rejects(
      () =>
        client.transcribe({
          audioBuffer: Buffer.from('1234'),
          mimeType: 'audio/wav',
          durationSeconds: 45,
        }),
      (err: unknown) => err instanceof SarvamError && err.httpStatus === 400,
    );
  });

  it('handles provider failures and malformed responses', async () => {
    const errorClient = new SaarasClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () => jsonRes(401, { error: { message: 'Bad key' } }),
    });
    await assert.rejects(
      () => errorClient.transcribe({ audioBuffer: Buffer.from('123'), mimeType: 'audio/wav' }),
      (err: unknown) => err instanceof SarvamError && err.code === 'AUTHENTICATION_ERROR',
    );

    const badShapeClient = new SaarasClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () => jsonRes(200, { unexpected: true }),
    });
    await assert.rejects(
      () => badShapeClient.transcribe({ audioBuffer: Buffer.from('123'), mimeType: 'audio/wav' }),
      (err: unknown) => err instanceof SarvamError && err.code === 'INVALID_MODEL_RESPONSE',
    );
  });
});

describe('BulbulClient (TTS)', () => {
  it('synthesizes speech and returns base64 audio metadata', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};

    const client = new BulbulClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async (input, init) => {
        capturedUrl = String(input);
        capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonRes(200, {
          request_id: 'bulbul-req-1',
          audios: ['SUQzBAAAAAA='],
        });
      },
    });

    const result = await client.synthesize({
      text: 'Open your assignment document and write one rough sentence.',
      targetLanguageCode: 'en-IN',
      speaker: 'shubh',
      codec: 'mp3',
      sampleRate: 22050,
    });

    assert.equal(capturedUrl, 'https://api.sarvam.ai/text-to-speech');
    assert.equal(capturedBody.model, 'bulbul:v3');
    assert.equal(capturedBody.target_language_code, 'en-IN');
    assert.equal(capturedBody.output_audio_codec, 'mp3');
    assert.equal(result.audioBase64, 'SUQzBAAAAAA=');
    assert.equal(result.contentType, 'audio/mpeg');
  });

  it('handles empty text, provider errors, and malformed responses', async () => {
    const client = new BulbulClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () => jsonRes(200, { audios: [] }),
    });

    await assert.rejects(
      () =>
        client.synthesize({
          text: '   ',
          codec: 'mp3',
          sampleRate: 22050,
        }),
      (err: unknown) => err instanceof SarvamError && err.code === 'BAD_REQUEST',
    );

    await assert.rejects(
      () =>
        client.synthesize({
          text: 'Hello student',
          codec: 'mp3',
          sampleRate: 22050,
        }),
      (err: unknown) => err instanceof SarvamError && err.code === 'INVALID_MODEL_RESPONSE',
    );

    const failClient = new BulbulClient({
      apiKey: 'sk_test_123456',
      maxRetries: 0,
      fetchImpl: async () => jsonRes(402, { error: { message: 'No credits' } }),
    });
    await assert.rejects(
      () =>
        failClient.synthesize({
          text: 'Hello student',
          codec: 'mp3',
          sampleRate: 22050,
        }),
      (err: unknown) => err instanceof SarvamError && err.code === 'INSUFFICIENT_CREDITS',
    );
  });
});

describe('SPEAK -> UNDERSTAND -> ACT end-to-end API flow (mocked)', () => {
  it('transcribes voice, creates understood session, and speaks the first action on demand', async () => {
    const app = createApp({
      saarasService: new SaarasService(
        new SaarasClient({
          apiKey: 'sk_test_123456',
          maxRetries: 0,
          fetchImpl: async () =>
            jsonRes(200, {
              request_id: 's1',
              transcript: 'I feel too tired to review my DBMS notes.',
              language_code: 'en-IN',
              language_probability: 0.99,
            }),
        }),
      ),
      sarvamService: new SarvamService(
        new SarvamClient({
          apiKey: 'sk_test_123456',
          maxRetries: 0,
          fetchImpl: async () =>
            jsonRes(200, {
              id: 'm1',
              model: 'sarvam-105b',
              choices: [
                {
                  index: 0,
                  message: {
                    role: 'assistant',
                    content: JSON.stringify({
                      task: 'Review DBMS notes',
                      blocker: 'LOW_ENERGY',
                      confidence: 0.9,
                      reason: 'The student says they feel too tired.',
                      clarificationNeeded: false,
                      clarificationQuestion: null,
                      suggestedFirstAction: 'Open your DBMS notes and skim only the first page headings.',
                    }),
                  },
                  finish_reason: 'stop',
                },
              ],
            }),
        }),
      ),
      bulbulService: new BulbulService(
        new BulbulClient({
          apiKey: 'sk_test_123456',
          maxRetries: 0,
          fetchImpl: async () =>
            jsonRes(200, {
              request_id: 'b1',
              audios: ['UklGRg=='],
            }),
        }),
      ),
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () => new Promise<void>((resolve) => server.close(() => resolve()));

    // SPEAK -> UNDERSTAND
    const speakUnderstandRes = await fetch(`${baseUrl}/api/speech/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from('fake-audio').toString('base64'),
        mimeType: 'audio/wav',
      }),
    });
    const suBody = (await speakUnderstandRes.json()) as {
      success: boolean;
      data: {
        transcription: { transcript: string };
        session: { id: string; source: string; state: string; blocker: string; firstAction: string };
      };
    };

    assert.equal(speakUnderstandRes.status, 200);
    assert.equal(suBody.success, true);
    assert.equal(suBody.data.session.source, 'voice');
    assert.equal(suBody.data.session.state, 'ACTION_OFFERED');
    assert.equal(suBody.data.session.blocker, 'LOW_ENERGY');

    // ACT (spoken first action on demand via Bulbul)
    const speakRes = await fetch(`${baseUrl}/api/sessions/${suBody.data.session.id}/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const speakBody = (await speakRes.json()) as {
      success: boolean;
      data: { text: string; audio: { audioBase64: string; codec: string } };
    };

    assert.equal(speakRes.status, 200);
    assert.equal(speakBody.success, true);
    assert.equal(speakBody.data.audio.audioBase64, 'UklGRg==');
    assert.equal(speakBody.data.audio.codec, 'mp3');
    assert.match(speakBody.data.text, /DBMS notes/i);
  });

  it('rejects invalid Bulbul language code with 400', async () => {
    const app = createApp({ sarvamConfig: { apiKey: 'sk_test_123456' } });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () => new Promise<void>((resolve) => server.close(() => resolve()));

    const res = await fetch(`${baseUrl}/api/speech/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello', targetLanguageCode: 'xx-YY' }),
    });
    assert.equal(res.status, 400);
  });
});
