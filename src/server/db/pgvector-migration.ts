import type { RawSqlClient } from './client';

/**
 * Opt-in `pgvector` HNSW Index Migration Helper
 * (`src/server/db/pgvector-migration.ts`).
 *
 * Safely checks whether the PostgreSQL `vector` extension is available before
 * creating `document_chunks.embedding_vec vector(64)` and an HNSW cosine index.
 * Returns `{ supported: false }` cleanly on embedded PGlite or servers without `pgvector`.
 */

export const PGVECTOR_EMBEDDING_DIM = 64;

export interface PgVectorMigrationResult {
  supported: boolean;
  applied: boolean;
  reason?: string;
}

export const PGVECTOR_HNSW_MIGRATION_SQL = `
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE document_chunks
  ADD COLUMN IF NOT EXISTS embedding_vec vector(${PGVECTOR_EMBEDDING_DIM});
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
  ON document_chunks
  USING hnsw (embedding_vec vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
`;

export async function applyPgVectorHnswMigration(
  client: Pick<RawSqlClient, 'query' | 'exec'>
): Promise<PgVectorMigrationResult> {
  try {
    const extCheck = await client.query<{ name: string }>(
      `SELECT name FROM pg_available_extensions WHERE name = 'vector' LIMIT 1;`
    );
    if (!extCheck.rows || extCheck.rows.length === 0) {
      return {
        supported: false,
        applied: false,
        reason:
          'PostgreSQL extension "vector" (pgvector) is not installed on this database engine; keeping JSON cosine fallback.',
      };
    }

    await client.exec(PGVECTOR_HNSW_MIGRATION_SQL);
    return {
      supported: true,
      applied: true,
    };
  } catch (err) {
    return {
      supported: false,
      applied: false,
      reason:
        err instanceof Error
          ? err.message
          : 'Unable to apply pgvector HNSW migration.',
    };
  }
}
