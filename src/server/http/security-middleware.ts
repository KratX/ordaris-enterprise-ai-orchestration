import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { parseEnv } from '../config/env';

/**
 * HTTP Security Headers & Pluggable Rate Limiting Middleware
 * (`src/server/http/security-middleware.ts`)
 *
 * Extracted from `src/server/http/app.ts` to keep HTTP hardening reusable and modular.
 */

export interface SecurityHeadersOptions {
  rawEnv?: Record<string, string | undefined>;
}

export const DEFAULT_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https:",
  "connect-src 'self' https:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/**
 * Applies baseline HTTP security response headers (including CSP) on all responses.
 * Sets `Strict-Transport-Security` in production or over HTTPS.
 */
export function createSecurityHeadersMiddleware(
  options: SecurityHeadersOptions = {}
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', DEFAULT_CONTENT_SECURITY_POLICY);

    let isProduction = process.env.NODE_ENV === 'production';
    let isHttpsAppUrl = false;
    try {
      const env = parseEnv(options.rawEnv ?? process.env);
      isProduction = env.NODE_ENV === 'production';
      isHttpsAppUrl = env.APP_URL.toLowerCase().startsWith('https://');
    } catch {
      // Fallback to process.env checks when rawEnv is intentionally invalid for tests
    }

    const forwardedProto = req.header('x-forwarded-proto');
    const isHttpsRequest =
      req.secure ||
      isHttpsAppUrl ||
      Boolean(
        forwardedProto &&
          forwardedProto.toLowerCase().split(',')[0]?.trim() === 'https'
      );

    if (isProduction || isHttpsRequest) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }

    next();
  };
}

export interface RateLimitIncrementResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Pluggable backend store interface for rate limiting.
 * Swap in a Redis or PostgreSQL implementation for multi-instance deployments.
 */
export interface RateLimitStore {
  increment(
    key: string,
    windowMs: number,
    maxRequests: number
  ): RateLimitIncrementResult | Promise<RateLimitIncrementResult>;
}

/**
 * Default bounded in-memory sliding-window store suitable for single-instance deployments.
 */
export function createInMemoryRateLimitStore(maxKeys = 5_000): RateLimitStore {
  const store = new Map<string, number[]>();
  let opsSincePrune = 0;

  const pruneExpired = (now: number, windowMs: number) => {
    const cutoff = now - windowMs;
    for (const [key, timestamps] of store.entries()) {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        store.delete(key);
      } else {
        store.set(key, kept);
      }
    }
    while (store.size > maxKeys) {
      const firstKey = store.keys().next().value;
      if (firstKey === undefined) break;
      store.delete(firstKey);
    }
  };

  return {
    increment(
      key: string,
      windowMs: number,
      maxRequests: number
    ): RateLimitIncrementResult {
      const now = Date.now();
      opsSincePrune += 1;
      if (opsSincePrune >= 250 || store.size > maxKeys) {
        opsSincePrune = 0;
        pruneExpired(now, windowMs);
      }

      const cutoff = now - windowMs;
      const active = (store.get(key) ?? []).filter((ts) => ts > cutoff);

      if (active.length >= maxRequests) {
        const oldest = active[0] ?? now;
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((oldest + windowMs - now) / 1000)
        );
        store.set(key, active);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
        };
      }

      active.push(now);
      store.set(key, active);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - active.length),
        retryAfterSeconds: 0,
      };
    },
  };
}

export interface RateLimiterOptions {
  /** Window duration in milliseconds. */
  windowMs: number;
  /** Maximum number of requests allowed per client key within `windowMs`. */
  maxRequests: number;
  /** Logical bucket name used in keys and logs. */
  bucket: string;
  /** Maximum number of tracked client keys when using the default in-memory store. */
  maxKeys?: number;
  /** Optional distributed store implementation (Redis / PostgreSQL). */
  store?: RateLimitStore;
  /** Optional bypass predicate (e.g., disabled in automated unit tests unless forced). */
  skip?: (req: Request) => boolean;
}

/**
 * Creates a sliding-window rate limiter keyed by client IP and bucket.
 * Responds with RFC 9457 `429 Too Many Requests` and a `Retry-After` header when exceeded.
 */
export function createInMemoryRateLimiter(
  options: RateLimiterOptions
): RequestHandler {
  const { windowMs, maxRequests, bucket, maxKeys = 5_000, skip } = options;
  const store = options.store ?? createInMemoryRateLimitStore(maxKeys);

  return (req: Request, res: Response, next: NextFunction) => {
    if (skip?.(req)) {
      next();
      return;
    }

    const forwardedFor = req.header('x-forwarded-for');
    const clientIp =
      forwardedFor?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = `${bucket}:${clientIp}`;

    const applyResult = (result: RateLimitIncrementResult) => {
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));

      if (!result.allowed) {
        const requestId =
          (req as Request & { requestId?: string }).requestId ?? 'rate-limited';
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        res.status(429).setHeader('cache-control', 'no-store').json({
          type: 'https://ordaris-runtime.dev/problems/rate-limit-exceeded',
          title: 'Rate limit exceeded',
          status: 429,
          code: 'RATE_LIMIT_EXCEEDED',
          detail: `Too many requests to ${bucket}. Retry after ${result.retryAfterSeconds} second(s).`,
          requestId,
        });
        return;
      }

      next();
    };

    try {
      const outcome = store.increment(key, windowMs, maxRequests);
      if (outcome instanceof Promise) {
        outcome.then(applyResult).catch(next);
      } else {
        applyResult(outcome);
      }
    } catch (err) {
      next(err);
    }
  };
}
