import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { appendRuntimeLog, redactSecretsFromText } from '../config/env';
import type { DatabaseContext } from '../db/client';
import { AgentConstraintError } from '../db/repositories/agent-repository';
import { TenantConstraintError } from '../db/repositories/tenant-repository';
import { EvalResourceNotFoundError, EvalValidationError } from '../modules/evals/eval-harness';
import { KnowledgeConstraintError } from '../modules/knowledge/knowledge-service';
import { RunConstraintError } from '../modules/runs/run-executor';
import { WorkflowDagValidationError } from '../modules/workflows/dag-validator';
import {
  ApprovalStateConflictError,
  recordAuditEvent,
  WorkflowResourceNotFoundError,
} from '../modules/workflows/workflow-engine';
import { AuthorizationError, type AuthenticatedActor } from '../policies/authorization';
import { ByokSessionValidationError } from '../security/session-key-vault';

/**
 * Central RFC 9457 Problem Details formatter & Express error-handling middleware
 * (`src/server/http/error-handler.ts`).
 *
 * Extracted from `src/server/http/app.ts` to keep route definitions concise and readable.
 */

export function sendProblemDetails(
  res: Response,
  requestId: string,
  status: number,
  code: string,
  title: string,
  detail: string
): void {
  res
    .status(status)
    .setHeader('x-request-id', requestId)
    .setHeader('cache-control', 'no-store')
    .json({
      type: `https://ordaris-runtime.dev/problems/${code.toLowerCase().replace(/_/g, '-')}`,
      title,
      status,
      code,
      detail: redactSecretsFromText(detail),
      requestId,
    });
}

export interface ApiErrorHandlerDeps {
  contextProvider: () => Promise<DatabaseContext>;
  getReqId: (req: Request) => string;
  rawEnv?: Record<string, string | undefined>;
}

/**
 * Express error-handling middleware that:
 * 1. Records denied RBAC / tenant / knowledge audit events automatically.
 * 2. Maps Zod, BYOK, Authorization, Domain constraint, Workflow DAG, and 413 body-limit
 *    errors to RFC 9457 Problem Details JSON.
 * 3. Masks unexpected 500 error messages in `NODE_ENV=production`.
 */
export function createApiErrorHandler(deps: ApiErrorHandlerDeps) {
  const { contextProvider, getReqId, rawEnv } = deps;

  return async (
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
  ): Promise<void> => {
    const requestId = getReqId(req);
    const resolvedActor = (
      req as Request & { resolvedActor?: AuthenticatedActor | null }
    ).resolvedActor;

    const alreadyAuditedByService =
      req.path.endsWith('/decision') ||
      req.path.endsWith('/execute') ||
      req.path.includes('/evals/suites/') ||
      req.path.includes('/eval-suites/');

    if (
      resolvedActor &&
      !alreadyAuditedByService &&
      (err instanceof AuthorizationError ||
        err instanceof TenantConstraintError ||
        err instanceof KnowledgeConstraintError)
    ) {
      try {
        const { db } = await contextProvider();
        const isLastOwnerError =
          err instanceof TenantConstraintError &&
          err.code === 'LAST_OWNER_PROTECTED';
        const actionLabel =
          err instanceof AuthorizationError
            ? err.action
            : isLastOwnerError
              ? 'member.last_owner_safeguard'
              : `${req.method.toLowerCase()}:${req.path}`;
        const resourceTypeLabel = isLastOwnerError
          ? 'membership'
          : err instanceof AuthorizationError && req.path.includes('/members')
            ? 'membership'
            : err instanceof KnowledgeConstraintError
              ? 'knowledge_document'
              : 'http_endpoint';
        const resourceIdLabel =
          (typeof req.params?.userId === 'string' && req.params.userId) ||
          (typeof req.params?.id === 'string' && req.params.id) ||
          (typeof req.body?.email === 'string' && req.body.email) ||
          req.path;

        await recordAuditEvent(db, {
          organizationId: resolvedActor.organizationId,
          actorUserId: resolvedActor.userId,
          actorRole: resolvedActor.role,
          action: actionLabel,
          resourceType: resourceTypeLabel,
          resourceId: resourceIdLabel,
          outcome: 'denied',
          metadata: {
            statusCode: err.statusCode,
            code: err.code,
            message: err.message,
            method: req.method,
            path: req.path,
            ...(typeof req.body?.email === 'string'
              ? { targetEmail: req.body.email }
              : {}),
            ...(typeof req.body?.displayName === 'string'
              ? { targetDisplayName: req.body.displayName }
              : {}),
            ...(typeof req.body?.role === 'string'
              ? { attemptedRole: req.body.role }
              : {}),
            ...(typeof req.params?.userId === 'string'
              ? { targetUserId: req.params.userId }
              : {}),
          },
        });
        appendRuntimeLog({
          level: 'WARN',
          component: isLastOwnerError
            ? 'last-owner-safeguard'
            : 'rbac-policy-guard',
          organizationId: resolvedActor.organizationId,
          message: `Blocked ${req.method} ${req.path} for role ${resolvedActor.role.toUpperCase()} (HTTP ${err.statusCode} ${err.code}): ${err.message}`,
          details: {
            organizationId: resolvedActor.organizationId,
            actorRole: resolvedActor.role,
            action: actionLabel,
            statusCode: err.statusCode,
            code: err.code,
            path: req.path,
          },
        });
      } catch {
        // Never fail error response if audit write fails
      }
    }

    if (err instanceof z.ZodError) {
      const detail = err.issues
        .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
        .join('; ');
      sendProblemDetails(
        res,
        requestId,
        400,
        'INVALID_REQUEST_BODY',
        'Validation failed',
        detail
      );
      return;
    }

    if (err instanceof ByokSessionValidationError) {
      sendProblemDetails(
        res,
        requestId,
        err.statusCode,
        err.code,
        'Invalid session BYOK token',
        err.message
      );
      return;
    }

    if (err instanceof AuthorizationError) {
      sendProblemDetails(
        res,
        requestId,
        err.statusCode,
        err.code,
        err.statusCode === 404
          ? 'Resource not found'
          : err.statusCode === 401
            ? 'Authentication required'
            : 'Insufficient permissions',
        err.message
      );
      return;
    }

    if (
      err instanceof TenantConstraintError ||
      err instanceof AgentConstraintError ||
      err instanceof RunConstraintError ||
      err instanceof KnowledgeConstraintError ||
      err instanceof WorkflowResourceNotFoundError ||
      err instanceof ApprovalStateConflictError ||
      err instanceof EvalResourceNotFoundError ||
      err instanceof EvalValidationError
    ) {
      sendProblemDetails(
        res,
        requestId,
        err.statusCode,
        err.code,
        'Domain constraint violation',
        err.message
      );
      return;
    }

    if (err instanceof WorkflowDagValidationError) {
      sendProblemDetails(
        res,
        requestId,
        422,
        err.code,
        'Invalid workflow DAG',
        err.message
      );
      return;
    }

    const bodyParserErr = err as {
      type?: string;
      status?: number;
      statusCode?: number;
    };
    if (
      bodyParserErr?.type === 'entity.too.large' ||
      bodyParserErr?.status === 413 ||
      bodyParserErr?.statusCode === 413
    ) {
      sendProblemDetails(
        res,
        requestId,
        413,
        'REQUEST_BODY_TOO_LARGE',
        'Payload too large',
        'The JSON request body exceeds the maximum allowed size for this endpoint.'
      );
      return;
    }

    appendRuntimeLog({
      level: 'ERROR',
      component: 'http-api',
      organizationId: resolvedActor?.organizationId ?? null,
      message: err instanceof Error ? err.message : 'Unexpected server error',
      details: {
        method: req.method,
        path: req.path,
        requestId,
        organizationId: resolvedActor?.organizationId ?? null,
      },
    });

    const isProd = (rawEnv?.NODE_ENV ?? process.env.NODE_ENV) === 'production';
    sendProblemDetails(
      res,
      requestId,
      500,
      'INTERNAL_SERVER_ERROR',
      'Internal server error',
      isProd
        ? 'An unexpected server error occurred. Reference requestId for diagnostics.'
        : err instanceof Error
          ? err.message
          : 'An unexpected server error occurred.'
    );
  };
}
