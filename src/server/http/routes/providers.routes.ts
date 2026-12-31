import type { Express, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { testProviderConnection } from '../../ai/provider-factory';
import { appendRuntimeLog, parseEnv, type AppEnv } from '../../config/env';
import type { DatabaseContext, OrdarisDatabase } from '../../db/client';
import {
  requireAuthorization,
  type AuthenticatedActor,
} from '../../policies/authorization';
import {
  clearByokScope,
  listByokProviderStatuses,
  normalizeByokProviderId,
  saveByokProviderKey,
  type ByokProviderId,
} from '../../security/session-key-vault';

export interface ProvidersRoutesDeps {
  contextProvider: () => Promise<DatabaseContext>;
  rawEnv?: Record<string, string | undefined>;
  resolveActorFromRequest: (
    req: Request,
    db: OrdarisDatabase,
    env: AppEnv
  ) => Promise<AuthenticatedActor | null>;
  unauthenticatedError: () => Error;
  getRequestByokScope: (
    req: Request,
    fallbackOrgId: string,
    strictSessionValidation?: boolean
  ) => string;
}

export function registerProvidersRoutes(
  app: Express,
  deps: ProvidersRoutesDeps
): void {
  const {
    contextProvider,
    rawEnv,
    resolveActorFromRequest,
    unauthenticatedError,
    getRequestByokScope,
  } = deps;

  // 7. Session-Scoped AES-256-GCM BYOK Vault (`/api/v1/providers/*` & `/api/v1/demo/byok*`)
  const handleGetByokKeys = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const env = parseEnv(rawEnv ?? process.env);
      const { db } = await contextProvider();
      const actor = await resolveActorFromRequest(req, db, env);
      if (!actor) {
        throw unauthenticatedError();
      }
      const byokScopeKey = getRequestByokScope(req, actor.organizationId, true);
      const statuses = listByokProviderStatuses(env, byokScopeKey);
      res.status(200).json({ data: statuses });
    } catch (err) {
      next(err);
    }
  };

  const handleSaveByokKey = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const env = parseEnv(rawEnv ?? process.env);
      const { db } = await contextProvider();
      const actor = await resolveActorFromRequest(req, db, env);
      if (!actor) {
        throw unauthenticatedError();
      }

      const byokScopeKey = getRequestByokScope(req, actor.organizationId, true);
      if (!byokScopeKey.startsWith('session:')) {
        requireAuthorization(actor, 'member.manage', {
          organizationId: actor.organizationId,
          resourceType: 'organization_secret',
        });
      }

      const providerSchema = z.object({
        provider: z.string().min(1),
        rawKey: z.string().optional(),
        apiKey: z.string().optional(),
      });
      const body = providerSchema.parse(req.body ?? {});
      const keyValue = body.rawKey ?? body.apiKey ?? '';
      const providerId: ByokProviderId =
        normalizeByokProviderId(body.provider) ?? 'gemini';
      const updated = saveByokProviderKey({
        scopeKey: byokScopeKey,
        provider: providerId,
        apiKey: keyValue,
      });

      appendRuntimeLog({
        level: 'INFO',
        component: 'session-key-vault',
        organizationId: actor.organizationId,
        message: keyValue.trim()
          ? `Saved AES-256-GCM encrypted Session BYOK key in RAM for ${providerId}`
          : `Removed Session BYOK override for ${providerId}`,
        details: {
          organizationId: actor.organizationId,
          byokScopeKey,
          provider: providerId,
          actorUserId: actor.userId,
        },
      });

      res.status(200).json({
        data: {
          updated,
          providers: listByokProviderStatuses(env, byokScopeKey),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  const handleDeleteByokKeys = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const env = parseEnv(rawEnv ?? process.env);
      const { db } = await contextProvider();
      const actor = await resolveActorFromRequest(req, db, env);
      if (!actor) {
        throw unauthenticatedError();
      }

      const byokScopeKey = getRequestByokScope(req, actor.organizationId, true);
      const providerParam = req.params.provider;
      let clearedCount = 0;

      if (providerParam) {
        const providerId = normalizeByokProviderId(String(providerParam));
        if (providerId) {
          saveByokProviderKey({
            scopeKey: byokScopeKey,
            provider: providerId,
            apiKey: '',
          });
          clearedCount = 1;
        }
      } else {
        clearedCount = clearByokScope(byokScopeKey).clearedCount;
      }

      appendRuntimeLog({
        level: 'INFO',
        component: 'session-key-vault',
        organizationId: actor.organizationId,
        message: `Wiped ${clearedCount} Session BYOK key(s) from RAM scope ${byokScopeKey}`,
        details: {
          organizationId: actor.organizationId,
          byokScopeKey,
          clearedCount,
          actorUserId: actor.userId,
        },
      });

      res.status(200).json({
        data: {
          clearedCount,
          scopeKey: byokScopeKey,
          providers: listByokProviderStatuses(env, byokScopeKey),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/v1/providers/keys', handleGetByokKeys);
  app.get('/api/v1/demo/byok', handleGetByokKeys);
  app.post('/api/v1/providers/keys', handleSaveByokKey);
  app.post('/api/v1/demo/byok', handleSaveByokKey);
  app.delete('/api/v1/providers/keys', handleDeleteByokKeys);
  app.delete('/api/v1/demo/byok', handleDeleteByokKeys);
  app.delete('/api/v1/demo/byok/:provider', handleDeleteByokKeys);

  app.post(
    '/api/v1/providers/test',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }

        const byokScopeKey = getRequestByokScope(req, actor.organizationId, true);
        const probeResult = await testProviderConnection(env, {
          provider: String(req.body?.provider ?? 'gemini'),
          scopeKey: byokScopeKey,
          organizationId: actor.organizationId,
        });

        res.status(200).json({
          data: probeResult,
        });
      } catch (err) {
        next(err);
      }
    }
  );

}
