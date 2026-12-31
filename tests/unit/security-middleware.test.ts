import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import {
  createInMemoryRateLimiter,
  createSecurityHeadersMiddleware,
} from '../../src/server/http/security-middleware';

function createMockReqRes(options?: {
  ip?: string;
  headers?: Record<string, string>;
  secure?: boolean;
}) {
  const headersSent = new Map<string, string>();
  const reqHeaders = Object.fromEntries(
    Object.entries(options?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
  );
  let statusCode = 200;
  let jsonBody: unknown;

  const req = {
    ip: options?.ip ?? '127.0.0.1',
    secure: options?.secure ?? false,
    requestId: 'req-test-1',
    header(name: string) {
      return reqHeaders[name.toLowerCase()];
    },
    socket: { remoteAddress: options?.ip ?? '127.0.0.1' },
  } as unknown as Request;

  const res = {
    setHeader(name: string, value: string) {
      headersSent.set(name.toLowerCase(), String(value));
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
      return res;
    },
  } as unknown as Response;

  return {
    req,
    res,
    getHeader: (name: string) => headersSent.get(name.toLowerCase()),
    getStatus: () => statusCode,
    getBody: () => jsonBody as Record<string, unknown>,
  };
}

test('createSecurityHeadersMiddleware sets baseline security headers and HSTS in production', () => {
  const mw = createSecurityHeadersMiddleware({
    rawEnv: {
      NODE_ENV: 'production',
      AUTH_SECRET: '0123456789abcdef0123456789abcdef',
      DEMO_MODE: 'false',
    },
  });

  const { req, res, getHeader } = createMockReqRes();
  let nextCalled = false;
  mw(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(getHeader('x-content-type-options'), 'nosniff');
  assert.equal(getHeader('x-frame-options'), 'DENY');
  assert.equal(getHeader('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(getHeader('x-dns-prefetch-control'), 'off');
  assert.ok(getHeader('permissions-policy'));
  assert.ok(getHeader('content-security-policy')?.includes("frame-ancestors 'none'"));
  assert.ok(getHeader('content-security-policy')?.includes("object-src 'none'"));
  assert.ok(getHeader('strict-transport-security')?.includes('max-age=31536000'));
});

test('createInMemoryRateLimiter returns 429 with Retry-After when limit is exceeded', () => {
  const limiter = createInMemoryRateLimiter({
    bucket: 'auth-token',
    windowMs: 60_000,
    maxRequests: 2,
  });

  const r1 = createMockReqRes({ ip: '10.0.0.1' });
  let nextCount = 0;
  limiter(r1.req, r1.res, () => {
    nextCount += 1;
  });
  const r2 = createMockReqRes({ ip: '10.0.0.1' });
  limiter(r2.req, r2.res, () => {
    nextCount += 1;
  });
  const r3 = createMockReqRes({ ip: '10.0.0.1' });
  limiter(r3.req, r3.res, () => {
    nextCount += 1;
  });

  assert.equal(nextCount, 2);
  assert.equal(r3.getStatus(), 429);
  assert.ok(r3.getHeader('retry-after'));
  assert.equal(r3.getBody().code, 'RATE_LIMIT_EXCEEDED');
  assert.equal(r3.getHeader('x-ratelimit-remaining'), '0');

  // Distinct IP is unaffected
  const otherIp = createMockReqRes({ ip: '10.0.0.2' });
  let otherNext = false;
  limiter(otherIp.req, otherIp.res, () => {
    otherNext = true;
  });
  assert.equal(otherNext, true);
});
