import type { Express, NextFunction, Request, Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { appendRuntimeLog, parseEnv, type AppEnv } from '../../config/env';
import type { DatabaseContext, OrdarisDatabase } from '../../db/client';
import { knowledgeDocuments } from '../../db/schema/knowledge';
import {
  getKnowledgeDocumentWithChunks,
  ingestKnowledgeDocument,
  searchKnowledgeChunks,
} from '../../modules/knowledge/knowledge-service';
import { recordAuditEvent } from '../../modules/workflows/workflow-engine';
import { deleteKnowledgeDocumentForActor } from '../../modules/workspace/demo-workspace-service';
import {
  requireAuthorization,
  type AuthenticatedActor,
} from '../../policies/authorization';

const ingestDocumentBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  sourceFilename: z.string().trim().min(1).max(200),
  mimeType: z
    .enum(['text/plain', 'text/markdown', 'application/json'])
    .default('text/markdown'),
  content: z.string().min(1),
});

export interface KnowledgeRoutesDeps {
  contextProvider: () => Promise<DatabaseContext>;
  rawEnv?: Record<string, string | undefined>;
  resolveActorFromRequest: (
    req: Request,
    db: OrdarisDatabase,
    env: AppEnv
  ) => Promise<AuthenticatedActor | null>;
  unauthenticatedError: () => Error;
}

export function registerKnowledgeRoutes(
  app: Express,
  deps: KnowledgeRoutesDeps
): void {
  const { contextProvider, resolveActorFromRequest, unauthenticatedError } = deps;

  // 10. Knowledge Documents (`GET /api/v1/knowledge/documents`, `GET /api/v1/knowledge/documents/:id`, `POST /api/v1/knowledge/documents`, `DELETE /api/v1/knowledge/documents/:id`, `GET /api/v1/knowledge/search`)
  app.get(
    '/api/v1/knowledge/documents',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        requireAuthorization(actor, 'document.view', {
          organizationId: actor.organizationId,
          resourceType: 'knowledge_document',
        });

        const docs = await db
          .select()
          .from(knowledgeDocuments)
          .where(eq(knowledgeDocuments.organizationId, actor.organizationId))
          .orderBy(desc(knowledgeDocuments.createdAt));

        res.status(200).json({ data: docs });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get(
    '/api/v1/knowledge/documents/:id',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        const targetOrgId =
          typeof req.query.organizationId === 'string' &&
          req.query.organizationId.trim()
            ? req.query.organizationId.trim()
            : actor.organizationId;

        const details = await getKnowledgeDocumentWithChunks(
          db,
          actor,
          targetOrgId,
          String(req.params.id)
        );
        res.status(200).json({ data: details });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/v1/knowledge/documents',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }

        const body = ingestDocumentBodySchema.parse(req.body);
        const result = await ingestKnowledgeDocument(
          db,
          actor,
          {
            organizationId: actor.organizationId,
            title: body.title,
            sourceFilename: body.sourceFilename,
            mimeType: body.mimeType,
            content: body.content,
          },
          {
            maxUploadBytes: env.MAX_UPLOAD_BYTES,
          }
        );

        await recordAuditEvent(db, {
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'document.upload',
          resourceType: 'knowledge_document',
          resourceId: result.document.id,
          outcome: 'allowed',
          metadata: {
            title: result.document.title,
            sourceFilename: result.document.sourceFilename,
            chunkCount: result.document.chunkCount,
            contentBytes: result.document.byteSize,
          },
        });

        res.status(201).json({ data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/v1/knowledge/documents/:id',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        const deleted = await deleteKnowledgeDocumentForActor(
          db,
          actor,
          actor.organizationId,
          String(req.params.id)
        );
        res.status(200).json({ data: deleted });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get(
    '/api/v1/knowledge/search',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        requireAuthorization(actor, 'document.view', {
          organizationId: actor.organizationId,
          resourceType: 'knowledge_document',
        });
        const query =
          typeof req.query.q === 'string' ? req.query.q.trim() : '';
        const topK = Math.max(
          1,
          Math.min(10, Number(req.query.topK ?? 5) || 5)
        );
        const mode =
          typeof req.query.mode === 'string' ? req.query.mode.trim() : 'hybrid';

        const chunks = await searchKnowledgeChunks(db, {
          organizationId: actor.organizationId,
          query: query || 'incident escalation policy',
          topK,
          minScore: mode === 'vector' ? 0.01 : 0.05,
        });

        const adjusted =
          mode === 'fts'
            ? [...chunks].sort(
                (a, b) =>
                  b.ftsScore +
                  b.lexicalOverlapScore -
                  (a.ftsScore + a.lexicalOverlapScore)
              )
            : mode === 'vector'
              ? [...chunks].sort((a, b) => b.vectorScore - a.vectorScore)
              : chunks;

        res.status(200).json({ data: adjusted.slice(0, topK) });
      } catch (err) {
        next(err);
      }
    }
  );

}
