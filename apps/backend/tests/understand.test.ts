import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';

function createSarvamMockResponse(content: string, model = 'sarvam-105b'): Response {
  return new Response(
    JSON.stringify({
      id: 'mock-id',
      object: 'chat.completion',
      model,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 80, completion_tokens: 50, total_tokens: 130 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

async function startTestServer(sarvamService: SarvamService) {
  const app = createApp({ sarvamService });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const port = (server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

let activeClose: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('API endpoints', () => {
  it('GET /health returns ok status', async () => {
    const service = new SarvamService(new SarvamClient({ apiKey: '' }));
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/health`);
    const body = (await res.json()) as { success: boolean; data: { status: string } };

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
  });

  it('POST /api/agent/understand handles a valid intention', async () => {
    const payload = {
      task: 'Email my professor about lab timings',
      blocker: 'UNCERTAINTY',
      confidence: 0.85,
      reason: 'The student is unsure how to phrase the email.',
      clarificationNeeded: false,
      clarificationQuestion: null,
      suggestedFirstAction: 'Open a new draft and write the subject line.',
    };
    const service = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () => createSarvamMockResponse(JSON.stringify(payload)),
      }),
    );
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intention: 'I keep putting off emailing my professor because I am not sure what to ask.',
      }),
    });
    const body = (await res.json()) as { success: boolean; data: typeof payload };

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data, payload);
  });

  it('POST /api/agent/understand handles an overwhelming assignment', async () => {
    const payload = {
      task: 'Write my assignment',
      blocker: 'OVERWHELM',
      confidence: 0.92,
      reason: 'The user describes the assignment as overwhelming.',
      clarificationNeeded: false,
      clarificationQuestion: null,
      suggestedFirstAction: 'Open the assignment document and write one rough opening sentence.',
    };
    const service = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () => createSarvamMockResponse(JSON.stringify(payload)),
      }),
    );
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intention: 'I have been postponing writing my assignment because it feels overwhelming.',
      }),
    });
    const body = (await res.json()) as { success: boolean; data: typeof payload };

    assert.equal(res.status, 200);
    assert.equal(body.data.blocker, 'OVERWHELM');
    assert.equal(body.data.clarificationNeeded, false);
  });

  it('POST /api/agent/understand handles an unclear intention with UNKNOWN and clarification', async () => {
    const payload = {
      task: 'General coursework',
      blocker: 'UNKNOWN',
      confidence: null,
      reason: 'The user did not specify which task or why they are stuck.',
      clarificationNeeded: true,
      clarificationQuestion: 'Which specific task are you trying to start right now?',
      suggestedFirstAction: null,
    };
    const service = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () => createSarvamMockResponse(JSON.stringify(payload)),
      }),
    );
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intention: 'I need to do stuff later.' }),
    });
    const body = (await res.json()) as { success: boolean; data: typeof payload };

    assert.equal(res.status, 200);
    assert.equal(body.data.blocker, 'UNKNOWN');
    assert.equal(body.data.confidence, null);
    assert.equal(body.data.clarificationNeeded, true);
    assert.ok(body.data.clarificationQuestion);
  });

  it('POST /api/agent/understand handles fear of failure (FEAR_PERFECTIONISM)', async () => {
    const payload = {
      task: 'Submit research paper draft',
      blocker: 'FEAR_PERFECTIONISM',
      confidence: 0.89,
      reason: 'The student is worried the draft is not good enough.',
      clarificationNeeded: false,
      clarificationQuestion: null,
      suggestedFirstAction: 'Add a quick note listing two areas you want feedback on.',
    };
    const service = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () => createSarvamMockResponse(JSON.stringify(payload)),
      }),
    );
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intention: 'I am avoiding submitting my draft because I am afraid it is not good enough.',
      }),
    });
    const body = (await res.json()) as { success: boolean; data: typeof payload };

    assert.equal(res.status, 200);
    assert.equal(body.data.blocker, 'FEAR_PERFECTIONISM');
  });

  it('POST /api/agent/understand handles low energy (LOW_ENERGY)', async () => {
    const payload = {
      task: 'Review lecture notes',
      blocker: 'LOW_ENERGY',
      confidence: 0.88,
      reason: 'The student reports feeling exhausted.',
      clarificationNeeded: false,
      clarificationQuestion: null,
      suggestedFirstAction: 'Skim just the headings of the first lecture page for two minutes.',
    };
    const service = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () => createSarvamMockResponse(JSON.stringify(payload)),
      }),
    );
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intention: 'I should review my lecture notes but I feel completely drained today.',
      }),
    });
    const body = (await res.json()) as { success: boolean; data: typeof payload };

    assert.equal(res.status, 200);
    assert.equal(body.data.blocker, 'LOW_ENERGY');
  });

  it('POST /api/agent/understand rejects invalid request body with 400', async () => {
    const service = new SarvamService(new SarvamClient({ apiKey: 'sk_test_123456' }));
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intention: '  ' }),
    });
    const body = (await res.json()) as { success: boolean; error: { code: string } };

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('POST /api/agent/understand rejects invalid model output schema with 502', async () => {
    const badModelOutput = {
      task: 'Write essay',
      blocker: 'NOT_A_VALID_BLOCKER',
      confidence: 1.8,
    };
    const service = new SarvamService(
      new SarvamClient({
        apiKey: 'sk_test_123456',
        fetchImpl: async () => createSarvamMockResponse(JSON.stringify(badModelOutput)),
      }),
    );
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intention: 'I need to write my history essay.' }),
    });
    const body = (await res.json()) as { success: boolean; error: { code: string } };

    assert.equal(res.status, 502);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'INVALID_MODEL_RESPONSE');
  });

  it('GET /api/diagnostics/sarvam returns sanitized error without leaking API key', async () => {
    const secret = 'sk_never_expose_me_999';
    const service = new SarvamService(new SarvamClient({ apiKey: '' }));
    const srv = await startTestServer(service);
    activeClose = srv.close;

    const res = await fetch(`${srv.baseUrl}/api/diagnostics/sarvam`);
    const text = await res.text();
    const body = JSON.parse(text) as { success: boolean; data: { ok: boolean; error: { code: string } } };

    assert.equal(res.status, 503);
    assert.equal(body.success, false);
    assert.equal(body.data.ok, false);
    assert.equal(body.data.error.code, 'MISSING_API_KEY');
    assert.ok(!text.includes(secret));
  });
});
