import type { RawSqlClient } from '../db/client';
import type {
  RateLimitIncrementResult,
  RateLimitStore,
} from './security-middleware';

/**
 * Distributed PostgreSQL-backed `RateLimitStore`
 * (`src/server/http/pg-rate-limit-store.ts`).
 *
 * Implements the `RateLimitStore` interface from `security-middleware.ts`
 * using an atomic fixed-window upsert in PostgreSQL (`rate_limit_buckets`).
 * Works on both external PostgreSQL 16 (`pg.Pool`) and embedded PGlite.
 */

export const RATE_LIMIT_BUCKETS_DDL = `
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  hit_count integer NOT NULL DEFAULT 1,
  window_reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_reset
  ON rate_limit_buckets (window_reset_at);
`;

export async function ensureRateLimitBucketsTable(
  client: Pick<RawSqlClient, 'exec'>
): Promise<void> {
  await client.exec(RATE_LIMIT_BUCKETS_DDL);
}

export function createPostgresRateLimitStore(
  client: Pick<RawSqlClient, 'query' | 'exec'>
): RateLimitStore & { pruneExpired: () => Promise<void> } {
  let initialized: Promise<void> | null = null;
  let opsSincePrune = 0;

  const ensureReady = async () => {
    if (!initialized) {
      initialized = ensureRateLimitBucketsTable(client).catch((err) => {
        initialized = null;
        throw err;
      });
    }
    await initialized;
  };

  const pruneExpired = async () => {
    await ensureReady();
    await client.query(
      'DELETE FROM rate_limit_buckets WHERE window_reset_at <= NOW();'
    );
  };

  return {
    pruneExpired,
    async increment(
      key: string,
      windowMs: number,
      maxRequests: number
    ): Promise<RateLimitIncrementResult> {
      await ensureReady();
      opsSincePrune += 1;
      if (opsSincePrune >= 250) {
        opsSincePrune = 0;
        void pruneExpired().catch(() => {
          // Non-fatal background cleanup
        });
      }

      const now = Date.now();
      const resetAtIso = new Date(now + windowMs).toISOString();

      const res = await client.query<{
        hit_count: number;
        window_reset_at: string | Date;
      }>(
        `INSERT INTO rate_limit_buckets (bucket_key, hit_count, window_reset_at)
         VALUES ($1, 1, $2::timestamptz)
         ON CONFLICT (bucket_key) DO UPDATE SET
           hit_count = CASE
             WHEN rate_limit_buckets.window_reset_at <= NOW() THEN 1
             ELSE rate_limit_buckets.hit_count + 1
           END,
           window_reset_at = CASE
             WHEN rate_limit_buckets.window_reset_at <= NOW() THEN $2::timestamptz
             ELSE rate_limit_buckets.window_reset_at
           END
         RETURNING hit_count, window_reset_at;`,
        [key, resetAtIso]
      );

      const row = res.rows[0];
      const count = Number(row?.hit_count ?? 1);
      const resetMs = row?.window_reset_at
        ? new Date(row.window_reset_at).getTime()
        : now + windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - now) / 1000));

      return {
        allowed: count <= maxRequests,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSeconds: count <= maxRequests ? 0 : retryAfterSeconds,
      };
    },
  };
}
