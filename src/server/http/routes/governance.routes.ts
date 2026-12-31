import type { Express, NextFunction, Request, Response } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  createLiveRuntimeModelProvider,
  createModelProvider,
  type LiveAiEngineMode,
  type ModelProvider,
} from '../../ai/provider-factory';
import { appendRuntimeLog, parseEnv, type AppEnv } from '../../config/env';
import type { DatabaseContext, OrdarisDatabase } from '../../db/client';
import { agentVersions } from '../../db/schema/agents';
import { evalSuites } from '../../db/schema/evals';
import { usageEvents, workflows, workflowVersions } from '../../db/schema/workflows';
import { runEvalExperiment } from '../../modules/evals/eval-harness';
import {
  createWorkflowDraft,
  getOrganizationUsageSummary,
  listAuditEvents,
  publishWorkflowVersion,
  recordAuditEvent,
  startWorkflowRun,
} from '../../modules/workflows/workflow-engine';
import {
  authorize,
  AuthorizationError,
  requireAuthorization,
  type AuthenticatedActor,
} from '../../policies/authorization';
import { resolveEffectiveEnvWithByok } from '../../security/session-key-vault';
import { sendProblemDetails } from '../error-handler';

const AI_ENGINE_ENUM = z.enum([
  'auto',
  'gemini-free',
  'openrouter-free',
  'chatgpt-free',
  'claude-free',
  'grok-free',
  'mock',
]);

const startWorkflowRunBodySchema = z.object({
  workflowVersionId: z.string().uuid().optional(),
  agentVersionId: z.string().uuid().optional(),
  inputPrompt: z
    .string()
    .trim()
    .min(1)
    .default('Evaluate production deployment risk score 150'),
  triggerNote: z.string().trim().optional(),
  initialVariables: z.record(z.string(), z.unknown()).optional(),
  riskOverrideExpression: z.string().trim().optional(),
  aiEngine: AI_ENGINE_ENUM.optional(),
  engine: AI_ENGINE_ENUM.optional(),
});

export interface GovernanceRoutesDeps {
  contextProvider: () => Promise<DatabaseContext>;
  rawEnv?: Record<string, string | undefined>;
  modelProvider?: ModelProvider;
  resolveActorFromRequest: (
    req: Request,
    db: OrdarisDatabase,
    env: AppEnv
  ) => Promise<AuthenticatedActor | null>;
  unauthenticatedError: () => Error;
  getReqId: (req: Request) => string;
  getRequestByokScope: (
    req: Request,
    fallbackOrgId: string,
    strictSessionValidation?: boolean
  ) => string;
}

export function registerGovernanceRoutes(
  app: Express,
  deps: GovernanceRoutesDeps
): void {
  const {
    contextProvider,
    resolveActorFromRequest,
    unauthenticatedError,
    getReqId,
    getRequestByokScope,
  } = deps;

  // 11. Workflows (`GET /api/v1/workflows`, `POST /api/v1/workflows`, `POST /api/v1/workflows/:id/publish`, `POST /api/v1/workflows/:id/runs`)
  app.get(
    '/api/v1/workflows',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        requireAuthorization(actor, 'workflow.view', {
          organizationId: actor.organizationId,
          resourceType: 'workflow',
        });

        const list = await db
          .select()
          .from(workflows)
          .where(eq(workflows.organizationId, actor.organizationId))
          .orderBy(desc(workflows.updatedAt));

        res.status(200).json({ data: list });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/v1/workflows',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        const created = await createWorkflowDraft(db, actor, {
          organizationId: actor.organizationId,
          slug: String(req.body?.slug ?? '').trim(),
          name: String(req.body?.name ?? '').trim(),
          description: String(req.body?.description ?? ''),
          graph: req.body?.draftGraph ?? req.body?.graph,
        });
        res.status(201).json({ data: created });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/v1/workflows/:id/publish',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        const published = await publishWorkflowVersion(db, actor, {
          organizationId: actor.organizationId,
          workflowId: String(req.params.id),
        });
        res.status(201).json({ data: published });
      } catch (err) {
        next(err);
      }
    }
  );

  const handleStartWorkflowRunRoute = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const env = parseEnv(deps.rawEnv ?? process.env);
      const { db } = await contextProvider();
      const actor = await resolveActorFromRequest(req, db, env);
      if (!actor) {
        throw unauthenticatedError();
      }
      const body = startWorkflowRunBodySchema.parse(req.body ?? {});
      const workflowId = String(req.params.id);

      const startAuth = authorize(actor, 'run.start', {
        organizationId: actor.organizationId,
        resourceType: 'workflow',
        resourceId: workflowId,
      });
      if (!startAuth.allowed) {
        await recordAuditEvent(db, {
          organizationId: actor.organizationId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'run.start',
          resourceType: 'workflow',
          resourceId: workflowId,
          outcome: 'denied',
          metadata: {
            reason: startAuth.reason,
            riskOverrideExpression: body.riskOverrideExpression ?? null,
          },
        });
        throw new AuthorizationError(startAuth);
      }

      let workflowVersionId = body.workflowVersionId;

      if (body.riskOverrideExpression) {
        const [wfRow] = await db
          .select()
          .from(workflows)
          .where(
            and(
              eq(workflows.id, workflowId),
              eq(workflows.organizationId, actor.organizationId)
            )
          )
          .limit(1);

        if (wfRow) {
          const mutatedGraph = {
            ...wfRow.draftGraphJson,
            nodes: wfRow.draftGraphJson.nodes.map((n) =>
              n.kind === 'tool' && n.toolName === 'calculator'
                ? {
                    ...n,
                    toolInput: { expression: body.riskOverrideExpression },
                  }
                : n
            ),
          };
          await db
            .update(workflows)
            .set({ draftGraphJson: mutatedGraph, updatedAt: new Date() })
            .where(eq(workflows.id, workflowId));
          const publishedOverride = await publishWorkflowVersion(db, actor, {
            organizationId: actor.organizationId,
            workflowId,
          });
          workflowVersionId = publishedOverride.version.id;
        }
      }

      if (!workflowVersionId) {
        const [latestWfVer] = await db
          .select()
          .from(workflowVersions)
          .where(eq(workflowVersions.workflowId, workflowId))
          .orderBy(desc(workflowVersions.versionNumber))
          .limit(1);
        workflowVersionId = latestWfVer?.id;
      }

      let agentVersionId = body.agentVersionId;
      if (!agentVersionId) {
        const [latestAgentVer] = await db
          .select()
          .from(agentVersions)
          .where(eq(agentVersions.organizationId, actor.organizationId))
          .orderBy(asc(agentVersions.versionNumber))
          .limit(1);
        agentVersionId = latestAgentVer?.id;
      }

      if (!workflowVersionId || !agentVersionId) {
        sendProblemDetails(
          res,
          getReqId(req),
          400,
          'MISSING_WORKFLOW_OR_AGENT_VERSION',
          'Missing published workflow or agent version',
          'Publish a workflow version and an agent version before starting a workflow run.'
        );
        return;
      }

      const byokScopeKey = getRequestByokScope(req, actor.organizationId);
      const effectiveEnv = resolveEffectiveEnvWithByok(env, byokScopeKey);
      const chosenEngine = body.aiEngine ?? body.engine;
      const activeProvider = chosenEngine
        ? createLiveRuntimeModelProvider(effectiveEnv, {
            engine: chosenEngine as LiveAiEngineMode,
          })
        : deps.modelProvider ?? createModelProvider(effectiveEnv);

      const started = await startWorkflowRun(db, actor, {
        organizationId: actor.organizationId,
        workflowVersionId,
        defaultAgentVersionId: agentVersionId,
        inputPrompt: body.triggerNote || body.inputPrompt,
        initialVariables: body.initialVariables,
        modelProvider: activeProvider,
      });

      appendRuntimeLog({
        level:
          started.run.status === 'waiting_approval' ? 'WARN' : 'INFO',
        component: 'workflow-dag',
        organizationId: actor.organizationId,
        message:
          started.run.status === 'waiting_approval'
            ? `Workflow run ${started.run.id.slice(0, 8)} paused at HITL gate "${started.pendingApproval?.nodeId ?? 'approval-gate-1'}" awaiting human reviewer decision.`
            : `Workflow run ${started.run.id.slice(0, 8)} completed DAG execution (${started.run.status}).`,
        details: {
          organizationId: actor.organizationId,
          runId: started.run.id,
          workflowId,
          status: started.run.status,
          pausedAtNodeId: started.pendingApproval?.nodeId ?? null,
          approvalRequestId: started.pendingApproval?.id ?? null,
        },
      });

      res.status(201).json({
        data: {
          ...started,
          status: started.run.status,
          runId: started.run.id,
          pausedAtNodeId: started.pendingApproval?.nodeId ?? null,
          approvalRequestId: started.pendingApproval?.id ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  app.post('/api/v1/workflows/:id/runs', handleStartWorkflowRunRoute);
  app.post('/api/v1/workflows/:id/execute', handleStartWorkflowRunRoute);

  // 11b. Evaluation Suites & Experiments (`POST /api/v1/eval-suites/:id/experiments` & `POST /api/v1/evals/suites/:id/run`)
  const handleRunEvalExperimentRoute = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const env = parseEnv(deps.rawEnv ?? process.env);
      const { db } = await contextProvider();
      const actor = await resolveActorFromRequest(req, db, env);
      if (!actor) {
        throw unauthenticatedError();
      }
      const suiteId = String(req.params.id);
      let agentVersionId =
        typeof req.body?.agentVersionId === 'string' &&
        req.body.agentVersionId.trim()
          ? req.body.agentVersionId.trim()
          : undefined;

      if (!agentVersionId) {
        const [suiteRow] = await db
          .select()
          .from(evalSuites)
          .where(
            and(
              eq(evalSuites.id, suiteId),
              eq(evalSuites.organizationId, actor.organizationId)
            )
          )
          .limit(1);

        const candidateVersions = await db
          .select()
          .from(agentVersions)
          .where(
            suiteRow
              ? and(
                  eq(agentVersions.organizationId, actor.organizationId),
                  eq(agentVersions.agentId, suiteRow.agentId)
                )
              : eq(agentVersions.organizationId, actor.organizationId)
          )
          .orderBy(asc(agentVersions.versionNumber));
        const fullToolVer = [...candidateVersions]
          .reverse()
          .find(
            (v) =>
              Array.isArray(v.toolAllowlist) &&
              v.toolAllowlist.includes('calculator') &&
              v.toolAllowlist.includes('knowledge_search')
          );
        agentVersionId =
          fullToolVer?.id ??
          candidateVersions[candidateVersions.length - 1]?.id;
      }

      if (!agentVersionId) {
        sendProblemDetails(
          res,
          getReqId(req),
          400,
          'MISSING_AGENT_VERSION',
          'Missing agent version',
          'Publish at least one agent version before running an evaluation experiment.'
        );
        return;
      }

      const rawEngineInput = req.body?.aiEngine ?? req.body?.engine;
      const requestedEngine =
        typeof rawEngineInput === 'string'
          ? (rawEngineInput as LiveAiEngineMode)
          : env.NODE_ENV === 'test'
            ? 'mock'
            : 'gemini-free';

      const byokScopeKey = getRequestByokScope(req, actor.organizationId);
      const effectiveEnv = resolveEffectiveEnvWithByok(env, byokScopeKey);

      const customProvider =
        requestedEngine && requestedEngine !== 'mock'
          ? createLiveRuntimeModelProvider(effectiveEnv, {
              engine: requestedEngine,
            })
          : undefined;

      const result = await runEvalExperiment(
        db,
        actor,
        {
          organizationId: actor.organizationId,
          suiteId,
          agentVersionId,
          providerMode: customProvider ? 'live' : 'mock',
        },
        {
          modelProvider: customProvider,
        }
      );

      const rawPassRate = Number(result.experiment.passRate ?? 1);
      appendRuntimeLog({
        level: 'INFO',
        component: 'eval-harness',
        organizationId: actor.organizationId,
        message: `Completed evaluation benchmark suite ${suiteId.slice(0, 8)} on ${requestedEngine}: ${result.experiment.passedCases}/${result.experiment.totalCases} golden cases passed (${result.experiment.passRate}%)`,
        details: {
          organizationId: actor.organizationId,
          suiteId,
          experimentId: result.experiment.id,
          engine: requestedEngine,
          passedCases: result.experiment.passedCases,
          totalCases: result.experiment.totalCases,
          passRate: result.experiment.passRate,
        },
      });
      res.status(201).json({
        data: {
          ...result,
          passRate: rawPassRate > 1 ? rawPassRate / 100 : rawPassRate,
          passedCases: result.experiment.passedCases,
          totalCases: result.experiment.totalCases,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  app.post('/api/v1/eval-suites/:id/experiments', handleRunEvalExperimentRoute);
  app.post('/api/v1/evals/suites/:id/run', handleRunEvalExperimentRoute);

  // 12. Usage & Audit Ledgers (`GET /api/v1/usage` & `GET /api/v1/audit-events`)
  app.get('/api/v1/usage', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const env = parseEnv(deps.rawEnv ?? process.env);
      const { db } = await contextProvider();
      const actor = await resolveActorFromRequest(req, db, env);
      if (!actor) {
        throw unauthenticatedError();
      }
      const summary = await getOrganizationUsageSummary(
        db,
        actor,
        actor.organizationId
      );
      const events = await db
        .select()
        .from(usageEvents)
        .where(eq(usageEvents.organizationId, actor.organizationId))
        .orderBy(desc(usageEvents.createdAt))
        .limit(50);

      res.status(200).json({
        data: {
          ...summary,
          events,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get(
    '/api/v1/audit-events',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const env = parseEnv(deps.rawEnv ?? process.env);
        const { db } = await contextProvider();
        const actor = await resolveActorFromRequest(req, db, env);
        if (!actor) {
          throw unauthenticatedError();
        }
        const events = await listAuditEvents(db, actor, {
          organizationId: actor.organizationId,
        });
        res.status(200).json({ data: events });
      } catch (err) {
        next(err);
      }
    }
  );

}
