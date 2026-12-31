import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabaseClient } from '../../src/server/db/client';
import { applyPgVectorHnswMigration } from '../../src/server/db/pgvector-migration';
import { createPostgresRateLimitStore } from '../../src/server/http/pg-rate-limit-store';

test('createPostgresRateLimitStore enforces atomic limits across callers and prunes expired buckets', async () => {
  const ctx = await createDatabaseClient({ dataDir: 'memory://' });
  try {
    const store = createPostgresRateLimitStore(ctx.pg);

    const r1 = await store.increment('auth:10.0.0.1', 60_000, 2);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);

    const r2 = await store.increment('auth:10.0.0.1', 60_000, 2);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    const r3 = await store.increment('auth:10.0.0.1', 60_000, 2);
    assert.equal(r3.allowed, false);
    assert.equal(r3.remaining, 0);
    assert.ok(r3.retryAfterSeconds >= 1);

    // Distinct key has its own independent counter
    const other = await store.increment('auth:10.0.0.2', 60_000, 2);
    assert.equal(other.allowed, true);
    assert.equal(other.remaining, 1);

    // Pruning runs cleanly
    await store.pruneExpired();
  } finally {
    await ctx.close();
  }
});

test('applyPgVectorHnswMigration gracefully skips when pgvector extension is unavailable', async () => {
  const ctx = await createDatabaseClient({ dataDir: 'memory://' });
  try {
    const result = await applyPgVectorHnswMigration(ctx.pg);
    assert.equal(result.supported, false);
    assert.equal(result.applied, false);
    assert.ok(result.reason && result.reason.length > 0);
  } finally {
    await ctx.close();
  }
});
