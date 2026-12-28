import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

let activeClose: (() => Promise<void>) | null = null;

afterEach(async () => {
  if (activeClose) {
    await activeClose();
    activeClose = null;
  }
});

describe('Railway hosting readiness & abuse protection', () => {
  it('validates environment config defaults and rejects invalid PORT or URL', () => {
    const cfg = loadConfig({});
    assert.equal(cfg.PORT, 3000);
    assert.equal(cfg.HOST, '0.0.0.0');
    assert.equal(cfg.AI_RATE_LIMIT_MAX, 60);
    assert.equal(cfg.SQLITE_DB_PATH, './data/companion.sqlite');

    const prodCfg = loadConfig({ NODE_ENV: 'production' });
    assert.equal(prodCfg.SQLITE_DB_PATH, '/tmp/unstuck/companion.sqlite');

    const explicitProdCfg = loadConfig({
      NODE_ENV: 'production',
      SQLITE_DB_PATH: '/custom/db.sqlite',
    });
    assert.equal(explicitProdCfg.SQLITE_DB_PATH, '/custom/db.sqlite');

    assert.throws(() => loadConfig({ PORT: '99999' }), /Invalid environment configuration/);
    assert.throws(
      () => loadConfig({ SARVAM_API_BASE_URL: 'not-a-url' }),
      /Invalid environment configuration/,
    );
  });

  it('serves /health cleanly and enforces rate limiting with 429 and Retry-After', async () => {
    const app = createApp({
      corsOrigin: 'https://unstuck.example.com',
      aiRateLimitMax: 2,
      aiRateLimitWindowMs: 60_000,
    });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeClose = () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      });

    const health = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://unstuck.example.com' },
    });
    assert.equal(health.status, 200);
    assert.equal(
      health.headers.get('access-control-allow-origin'),
      'https://unstuck.example.com',
    );
    const healthJson = (await health.json()) as { success: boolean; data: { status: string } };
    assert.equal(healthJson.success, true);
    assert.equal(healthJson.data.status, 'ok');

    // First 2 requests pass rate limiter (return 400 validation error, not 429)
    const r1 = await fetch(`${baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const r2 = await fetch(`${baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.notEqual(r1.status, 429);
    assert.notEqual(r2.status, 429);

    // 3rd request within window is rate limited
    const r3 = await fetch(`${baseUrl}/api/agent/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));
    const body = (await r3.json()) as {
      success: boolean;
      error: { code: string };
    };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'RATE_LIMITED');
  });
});
