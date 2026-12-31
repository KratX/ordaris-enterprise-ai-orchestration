import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { appendRuntimeLog } from '../../src/server/config/env';
import { createDatabaseClient } from '../../src/server/db/client';
import { createApiApp } from '../../src/server/http/app';
import { signOAuthState } from '../../src/server/http/auth';

test('HTTP Security Hardening: CSP headers, strict OAuth CSRF cookie binding, scoped 1mb vs 10mb body limits, and JSON log format', async () => {
  const ctx = await createDatabaseClient({ dataDir: 'memory://' });
  const testSecret = 'security-hardening-test-secret-0123456789abcdef';
  const app = createApiApp({
    contextProvider: async () => ctx,
    rawEnv: {
      NODE_ENV: 'production',
      PUBLIC_DEMO_SANDBOX: 'false',
      DEMO_MODE: 'false',
      AI_MODE: 'demo',
      AUTH_SECRET: testSecret,
      AUTH_GITHUB_ID: 'gh-test-client-id',
      AUTH_GITHUB_SECRET: 'gh-test-client-secret',
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Security headers + CSP + HSTS on production response
    const healthRes = await fetch(`${baseUrl}/api/v1/health/live`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(
      healthRes.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    assert.ok(
      healthRes.headers
        .get('content-security-policy')
        ?.includes("default-src 'self'")
    );
    assert.ok(
      healthRes.headers
        .get('content-security-policy')
        ?.includes("frame-ancestors 'none'")
    );
    assert.ok(
      healthRes.headers
        .get('strict-transport-security')
        ?.includes('max-age=31536000')
    );

    // 2. OAuth callback rejects valid HMAC-signed state when cookie is MISSING
    const validSignedState = signOAuthState('/', testSecret);
    const oauthMissingCookieRes = await fetch(
      `${baseUrl}/api/v1/auth/github/callback?code=fake-code&state=${encodeURIComponent(validSignedState)}`
    );
    assert.equal(oauthMissingCookieRes.status, 400);
    const oauthMissingJson = (await oauthMissingCookieRes.json()) as {
      code?: string;
    };
    assert.equal(oauthMissingJson.code, 'INVALID_OAUTH_STATE');

    // 3. OAuth callback rejects mismatched cookie
    const otherSignedState = signOAuthState('/', testSecret);
    const oauthMismatchRes = await fetch(
      `${baseUrl}/api/v1/auth/github/callback?code=fake-code&state=${encodeURIComponent(validSignedState)}`,
      {
        headers: {
          cookie: `ordaris_oauth_state=${encodeURIComponent(otherSignedState)}`,
        },
      }
    );
    assert.equal(oauthMismatchRes.status, 400);
    const oauthMismatchJson = (await oauthMismatchRes.json()) as {
      code?: string;
    };
    assert.equal(oauthMismatchJson.code, 'INVALID_OAUTH_STATE');

    // 4. Scoped JSON body limit: >1 MiB rejected (413) on normal routes
    const bigPayload = JSON.stringify({ pad: 'a'.repeat(1_200_000) });
    const tokenTooBigRes = await fetch(`${baseUrl}/api/v1/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: bigPayload,
    });
    assert.equal(tokenTooBigRes.status, 413);
    const tooBigJson = (await tokenTooBigRes.json()) as { code?: string };
    assert.equal(tooBigJson.code, 'REQUEST_BODY_TOO_LARGE');

    // 5. Scoped JSON body limit: >1 MiB passes JSON parser on /api/v1/knowledge/documents
    const docLargeRes = await fetch(`${baseUrl}/api/v1/knowledge/documents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: bigPayload,
    });
    assert.notEqual(
      docLargeRes.status,
      413,
      '/api/v1/knowledge/documents should accept >1 MiB payloads past the body parser'
    );
    assert.equal(docLargeRes.status, 401);

    // 6. Structured JSON logging toggle (LOG_FORMAT=json) does not throw and keeps redacted message
    const prevFormat = process.env.LOG_FORMAT;
    process.env.LOG_FORMAT = 'json';
    try {
      const entry = appendRuntimeLog({
        level: 'INFO',
        component: 'security-test',
        message: 'Structured JSON check',
        details: { requestId: 'req-json-1' },
      });
      assert.equal(entry.level, 'INFO');
      assert.equal(entry.component, 'security-test');
    } finally {
      if (prevFormat === undefined) {
        delete process.env.LOG_FORMAT;
      } else {
        process.env.LOG_FORMAT = prevFormat;
      }
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await ctx.close();
  }
});
