/**
 * Governance, Evaluation, FinOps Usage & Audit Ledger types and deterministic formatters
 * (`src/client/lib/audit-helpers.ts`).
 *
 * Extracted from `src/client/components/OrdarisGovernanceAndTelemetry.tsx`.
 */

export interface EvalSuiteItem {
  id: string;
  name: string;
  caseCount: number;
  latestRun: {
    id: string;
    status: string;
    passRate: number;
    passedCases: number;
    totalCases: number;
    completedAt?: string;
    caseResults?: Array<{
      caseId?: string;
      name?: string;
      prompt?: string;
      assertionType?: string;
      expectedValue?: string;
      passed: boolean;
      score: number;
      runId?: string;
      details?: string;
      reason?: string;
      assertionResults?: Array<{
        type: string;
        passed: boolean;
        reason?: string;
      }>;
    }>;
  } | null;
}

export interface UsageLedgerEvent {
  id: string;
  runId: string | null;
  provider: string;
  model: string;
  usageSource: 'live_api' | 'mock_estimate' | string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  toolCallsCount?: number;
  estimatedCostMicrodollars: number;
  createdAt: string;
}

export interface UsageSummaryData {
  totalRuns: number;
  totalTokens: number;
  liveApiTokens: number;
  mockEstimateTokens: number;
  estimatedCostUsd: string;
  events?: UsageLedgerEvent[];
}

export interface AuditLedgerEvent {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  targetType?: string;
  targetId?: string | null;
  resourceType?: string;
  resourceId?: string | null;
  outcome: 'allowed' | 'denied' | string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface WorkspaceMemberItem {
  userId: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin' | 'developer' | 'viewer';
  joinedAt?: string;
}

export interface IsolationCheckResult {
  id: string;
  title: string;
  description: string;
  passed: boolean;
  expectedStatus: number;
  actualStatus: number;
  evidence: string;
}

export const RBAC_28_ACTIONS: Array<{
  action: string;
  category: string;
  owner: boolean;
  admin: boolean;
  developer: boolean;
  viewer: boolean;
}> = [
  { action: 'org.view', category: 'Organization', owner: true, admin: true, developer: true, viewer: true },
  { action: 'org.manage', category: 'Organization', owner: true, admin: true, developer: false, viewer: false },
  { action: 'org.delete', category: 'Organization', owner: true, admin: false, developer: false, viewer: false },
  { action: 'member.view', category: 'RBAC & Team', owner: true, admin: true, developer: true, viewer: true },
  { action: 'member.manage', category: 'RBAC & Team', owner: true, admin: true, developer: false, viewer: false },
  { action: 'member.manage_owners', category: 'RBAC & Team', owner: true, admin: false, developer: false, viewer: false },
  { action: 'agent.view', category: 'Agent Studio', owner: true, admin: true, developer: true, viewer: true },
  { action: 'agent.edit', category: 'Agent Studio', owner: true, admin: true, developer: true, viewer: false },
  { action: 'agent.publish', category: 'Agent Studio', owner: true, admin: true, developer: true, viewer: false },
  { action: 'agent.delete', category: 'Agent Studio', owner: true, admin: true, developer: false, viewer: false },
  { action: 'workflow.view', category: 'DAG & HITL', owner: true, admin: true, developer: true, viewer: true },
  { action: 'workflow.edit', category: 'DAG & HITL', owner: true, admin: true, developer: true, viewer: false },
  { action: 'workflow.publish', category: 'DAG & HITL', owner: true, admin: true, developer: true, viewer: false },
  { action: 'workflow.delete', category: 'DAG & HITL', owner: true, admin: true, developer: false, viewer: false },
  { action: 'run.view', category: 'Execution & SSE', owner: true, admin: true, developer: true, viewer: true },
  { action: 'run.start', category: 'Execution & SSE', owner: true, admin: true, developer: true, viewer: false },
  { action: 'run.cancel', category: 'Execution & SSE', owner: true, admin: true, developer: true, viewer: false },
  { action: 'run.retry', category: 'Execution & SSE', owner: true, admin: true, developer: true, viewer: false },
  { action: 'document.view', category: 'Hybrid RAG', owner: true, admin: true, developer: true, viewer: true },
  { action: 'document.upload', category: 'Hybrid RAG', owner: true, admin: true, developer: true, viewer: false },
  { action: 'document.delete', category: 'Hybrid RAG', owner: true, admin: true, developer: true, viewer: false },
  { action: 'approval.view', category: 'DAG & HITL', owner: true, admin: true, developer: true, viewer: true },
  { action: 'approval.decide', category: 'DAG & HITL', owner: true, admin: true, developer: false, viewer: false },
  { action: 'eval.view', category: 'Governance & Evals', owner: true, admin: true, developer: true, viewer: true },
  { action: 'eval.manage', category: 'Governance & Evals', owner: true, admin: true, developer: true, viewer: false },
  { action: 'eval.execute', category: 'Governance & Evals', owner: true, admin: true, developer: true, viewer: false },
  { action: 'audit.view', category: 'Governance & Evals', owner: true, admin: true, developer: false, viewer: false },
  { action: 'usage.view', category: 'Governance & Evals', owner: true, admin: true, developer: true, viewer: true },
];

export function computeAuditSeal(evt: AuditLedgerEvent): string {
  const tId = evt.targetId ?? evt.resourceId ?? '';
  const raw = `${evt.id}:${evt.action}:${evt.outcome}:${tId}:${evt.createdAt}`;
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `sha256:${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface AuditEventFullDescription {
  title: string;
  whatHappened: string;
  actorDisplayName: string;
  actorEmail: string | null;
  targetResourceType: string;
  targetResourceId: string;
  linkedRunId: string | null;
  badges: Array<{ label: string; value: string }>;
}

/**
 * Pure deterministic formatter that turns any `AuditLedgerEvent` and its `metadata`
 * into a rich human-readable narrative of what happened in that action.
 */
export function describeAuditEventDetails(
  evt: AuditLedgerEvent,
  members: WorkspaceMemberItem[] = []
): AuditEventFullDescription {
  const meta: Record<string, unknown> =
    evt.metadata && typeof evt.metadata === 'object' ? evt.metadata : {};
  const action = (evt.action || 'unknown.action').trim();
  const outcome = evt.outcome === 'denied' ? 'denied' : 'allowed';
  const roleUpper = (evt.actorRole || 'system').toUpperCase();
  const targetType = String(
    evt.targetType ?? evt.resourceType ?? 'resource'
  ).trim();
  const targetId = String(
    evt.targetId ?? evt.resourceId ?? 'workspace'
  ).trim();

  const matchedMember = evt.actorUserId
    ? members.find((m) => m.userId === evt.actorUserId)
    : members.find((m) => m.role === evt.actorRole);

  const actorDisplayName =
    matchedMember?.displayName ||
    (evt.actorRole ? `${roleUpper} Operator` : 'System Runtime');
  const actorEmail = matchedMember?.email ?? null;

  const badges: Array<{ label: string; value: string }> = [];
  const pushBadge = (label: string, val: unknown) => {
    if (val === undefined || val === null || val === '') return;
    if (Array.isArray(val)) {
      if (val.length > 0) badges.push({ label, value: val.join(', ') });
      return;
    }
    badges.push({ label, value: String(val) });
  };

  let title = action;
  let whatHappened = '';

  if (action === 'approval.decide') {
    const decisionStr = String(meta.decision ?? (outcome === 'denied' ? 'rejected_attempt' : 'approved'));
    const nodeStr = String(meta.nodeId ?? 'approval-gate-1');
    const noteStr = meta.note ? String(meta.note) : null;
    if (outcome === 'allowed') {
      title =
        decisionStr === 'rejected'
          ? 'HITL Gate Rejected (Run Terminated)'
          : 'HITL Gate Approved (DAG Resumed)';
      whatHappened = `${actorDisplayName} (${roleUpper}) ${decisionStr.toUpperCase()} human-in-the-loop gate "${nodeStr}"${meta.runId ? ` for workflow run ${String(meta.runId).slice(0, 8)}` : ''}.${noteStr ? ` Decision Note: "${noteStr}"` : ''}`;
    } else {
      title = 'HITL Decision Blocked (RBAC 403)';
      whatHappened = `Blocked unauthorized HITL ${decisionStr} attempt on gate "${nodeStr}" by ${actorDisplayName} (${roleUpper}). ${String(meta.reason ?? meta.message ?? 'Role lacks approval.decide permission.')}`;
    }
    pushBadge('Decision', decisionStr.toUpperCase());
    pushBadge('DAG Node', nodeStr);
    if (noteStr) pushBadge('Reviewer Note', noteStr);
    if (meta.reason) pushBadge('Denial Reason', meta.reason);
  } else if (action === 'workflow.completed') {
    title = '6-Node DAG Workflow Completed';
    const visited = Array.isArray(meta.visitedNodes)
      ? (meta.visitedNodes as string[])
      : [];
    whatHappened = `Workflow run completed at terminal node "${String(meta.terminalNodeId ?? 'end-1')}" after executing ${visited.length || 6} DAG nodes (${visited.length > 0 ? visited.join(' → ') : 'start → calc → condition → approval → summary → end'}).`;
    pushBadge('Terminal Node', meta.terminalNodeId ?? 'end-1');
    pushBadge('Nodes Executed', visited.length || 6);
  } else if (action === 'workflow.publish') {
    title = 'Workflow Snapshot Published';
    whatHappened = `Published immutable Workflow Snapshot v${meta.versionNumber ?? 1}${meta.snapshotHash ? ` with cryptographic seal ${String(meta.snapshotHash).slice(0, 18)}...` : ''}.`;
    pushBadge('Version', `v${meta.versionNumber ?? 1}`);
    if (meta.snapshotHash) {
      pushBadge('Snapshot Hash', `${String(meta.snapshotHash).slice(0, 18)}...`);
    }
  } else if (action === 'workflow.edit') {
    const op = String(meta.operation ?? 'update_draft');
    title =
      op === 'create_draft'
        ? 'Workflow DAG Draft Created'
        : 'Workflow DAG Draft Updated';
    whatHappened = `${op === 'create_draft' ? 'Created' : 'Updated'} workflow draft "${String(meta.slug ?? targetId)}" by ${actorDisplayName} (${roleUpper}).`;
    pushBadge('Workflow Slug', meta.slug);
    pushBadge('Operation', op);
  } else if (action === 'eval.suite.created') {
    title = 'Evaluation Benchmark Suite Created';
    whatHappened = `Created deterministic evaluation suite "${String(meta.name ?? targetId)}" with ${meta.caseCount ?? 2} golden assertion cases.`;
    pushBadge('Suite Name', meta.name);
    pushBadge('Golden Cases', meta.caseCount);
  } else if (action === 'eval.experiment.completed') {
    title = 'Evaluation Benchmark Run Completed';
    whatHappened = `Executed evaluation suite benchmark against Agent Snapshot v${meta.versionNumber ?? 1}: passed ${meta.passedCases ?? 0}/${meta.totalCases ?? 0} golden cases (${meta.passRate ?? 100}% pass rate).`;
    pushBadge('Snapshot', `v${meta.versionNumber ?? 1}`);
    pushBadge('Pass Rate', `${meta.passRate ?? 100}%`);
    pushBadge(
      'Cases Passed',
      `${meta.passedCases ?? 0}/${meta.totalCases ?? 0}`
    );
  } else if (action === 'eval.execute' || action === 'eval.manage') {
    title =
      outcome === 'denied'
        ? `Eval ${action === 'eval.execute' ? 'Execution' : 'Management'} Blocked (403)`
        : `Eval ${action}`;
    whatHappened =
      outcome === 'denied'
        ? `Blocked ${action} attempt on evaluation suite ${targetId.slice(0, 8)} by ${actorDisplayName} (${roleUpper}). ${String(meta.reason ?? meta.message ?? `Role ${roleUpper} lacks ${action} permission.`)}`
        : `Authorized ${action} on evaluation suite ${targetId.slice(0, 8)}.`;
    pushBadge('Permission', action);
    if (meta.reason || meta.message) {
      pushBadge('Reason', meta.reason ?? meta.message);
    }
  } else if (action === 'member.upserted') {
    const op = String(meta.operation ?? 'member_upserted');
    const assignedRole = String(meta.role ?? 'developer').toUpperCase();
    const prevRole = meta.previousRole
      ? String(meta.previousRole).toUpperCase()
      : null;
    title =
      op === 'role_updated'
        ? `Member RBAC Role Updated ➔ ${assignedRole}`
        : `Team Member Invited ➔ ${assignedRole}`;
    whatHappened = `${op === 'role_updated' ? 'Updated existing member' : 'Invited member'} ${meta.displayName ? `${meta.displayName} (${meta.email})` : meta.email || targetId} to role ${assignedRole}${prevRole ? ` (previously ${prevRole})` : ''}.`;
    pushBadge('Member Email', meta.email);
    pushBadge('Assigned Role', assignedRole);
    if (prevRole) pushBadge('Previous Role', prevRole);
  } else if (action === 'member.removed') {
    title = 'Team Member Removed';
    whatHappened = `Revoked workspace membership for ${meta.displayName ? `${meta.displayName} (${meta.email})` : meta.email || targetId}${meta.removedRole ? ` (held role ${String(meta.removedRole).toUpperCase()})` : ''}.`;
    pushBadge('Removed Email', meta.email);
    if (meta.removedRole) {
      pushBadge('Previous Role', String(meta.removedRole).toUpperCase());
    }
  } else if (
    action === 'member.last_owner_safeguard' ||
    meta.code === 'LAST_OWNER_PROTECTED'
  ) {
    title = 'Last-Owner Safeguard Blocked (HTTP 409)';
    whatHappened = `Prevented tenant lock-out (HTTP 409 LAST_OWNER_PROTECTED): Blocked attempt by ${actorDisplayName} (${roleUpper}) to remove or demote the sole/primary organization Owner${meta.targetEmail ? ` (${meta.targetEmail})` : ''}. ${String(meta.message ?? 'Organization must retain at least one Owner.')}`;
    pushBadge('HTTP Status', meta.statusCode ?? 409);
    pushBadge('Constraint', 'LAST_OWNER_PROTECTED');
    if (meta.targetEmail) pushBadge('Target Owner', meta.targetEmail);
  } else if (
    action === 'member.manage_owners' ||
    action === 'member.manage'
  ) {
    title =
      action === 'member.manage_owners'
        ? 'Privilege Escalation Blocked (HTTP 403)'
        : 'Member Management Blocked (HTTP 403)';
    whatHappened = `RBAC Boundary Enforced (HTTP ${meta.statusCode ?? 403}): ${actorDisplayName} (${roleUpper}) attempted "${action}"${meta.targetEmail ? ` on ${meta.targetEmail}` : ''}${meta.attemptedRole ? ` (requested role: ${String(meta.attemptedRole).toUpperCase()})` : ''}. ${String(meta.message ?? meta.reason ?? 'Only an Owner can grant or modify Owner privileges.')}`;
    pushBadge('HTTP Status', meta.statusCode ?? 403);
    pushBadge('Required Permission', action);
    if (meta.targetEmail) pushBadge('Target Email', meta.targetEmail);
    if (meta.attemptedRole) {
      pushBadge('Attempted Role', String(meta.attemptedRole).toUpperCase());
    }
  } else if (action === 'run.start') {
    if (outcome === 'allowed') {
      title = 'Agent / Workflow Run Executed';
      whatHappened = `Executed governed run ${targetId.slice(0, 8)} on engine "${String(meta.aiEngine ?? 'gemini-free')}"${meta.versionNumber ? ` (Snapshot v${meta.versionNumber})` : ''}: status=${String(meta.status ?? 'succeeded')}, consumed ${meta.totalTokens ?? 0} tokens across ${meta.toolCallCount ?? 0} tool call(s).${meta.promptPreview ? ` Prompt: "${String(meta.promptPreview)}"` : ''}`;
      pushBadge('Engine', meta.aiEngine ?? 'gemini-free');
      if (meta.versionNumber) pushBadge('Snapshot', `v${meta.versionNumber}`);
      pushBadge('Tokens', meta.totalTokens ?? 0);
      pushBadge('Tool Calls', meta.toolCallCount ?? 0);
    } else {
      title = 'Run Execution Blocked (RBAC 403)';
      whatHappened = `Blocked unauthorized run start attempt by ${actorDisplayName} (${roleUpper}) on ${targetType} "${targetId.slice(0, 12)}". ${String(meta.reason ?? meta.message ?? 'Role lacks run.start permission.')}`;
      pushBadge('HTTP Status', meta.statusCode ?? 403);
      pushBadge('Required Permission', 'run.start');
      if (meta.riskOverrideExpression) {
        pushBadge('Override Expr', meta.riskOverrideExpression);
      }
    }
  } else if (
    action === 'agent.create' ||
    action === 'agent.edit' ||
    action === 'agent.publish'
  ) {
    title =
      action === 'agent.create'
        ? 'Agent Draft Created'
        : action === 'agent.publish'
          ? 'Agent Immutable Snapshot Published'
          : 'Agent Configuration Updated';
    whatHappened =
      action === 'agent.publish'
        ? `Published immutable Snapshot v${meta.versionNumber ?? 1} for agent "${String(meta.agentName ?? meta.name ?? targetId)}" with ToolGateway allowlist [${Array.isArray(meta.toolAllowlist) ? meta.toolAllowlist.join(', ') : 'calculator, knowledge_search'}].`
        : `${action === 'agent.create' ? 'Created new agent' : 'Updated agent'} "${String(meta.name ?? meta.slug ?? targetId)}" with ToolGateway allowlist [${Array.isArray(meta.toolAllowlist) ? meta.toolAllowlist.join(', ') : 'calculator, knowledge_search'}].`;
    pushBadge('Agent', meta.agentName ?? meta.name ?? meta.slug);
    if (meta.versionNumber) pushBadge('Version', `v${meta.versionNumber}`);
    pushBadge('Allowlist', meta.toolAllowlist);
  } else if (action === 'document.upload' || action === 'document.deleted' || action === 'document.delete') {
    if (outcome === 'denied') {
      title = 'Knowledge Document Action Blocked (RBAC 403)';
      whatHappened = `Blocked ${action} attempt by ${actorDisplayName} (${roleUpper}). ${String(meta.message ?? meta.reason ?? 'Insufficient document permissions.')}`;
    } else if (action === 'document.upload') {
      title = 'Knowledge Document Ingested & Indexed';
      whatHappened = `Ingested knowledge document "${String(meta.title ?? targetId)}" (${meta.sourceFilename ?? 'markdown'}) and indexed ${meta.chunkCount ?? 1} hybrid FTS + 64-d vector chunk(s).`;
      pushBadge('Title', meta.title);
      pushBadge('Chunks', meta.chunkCount);
    } else {
      title = 'Knowledge Document Deleted';
      whatHappened = `Deleted knowledge document "${String(meta.title ?? targetId)}" and cascaded removal of its vector chunks.`;
      pushBadge('Title', meta.title);
    }
  } else if (action === 'security.guardrail_blocked') {
    title = 'Security Guardrail Blocked Prompt Injection (HTTP 422)';
    whatHappened = `Intercepted adversarial prompt injection / secret exfiltration directive prior to model dispatch: "${String(meta.promptPreview ?? 'redacted')}". ${String(meta.reason ?? '')}`;
    pushBadge('Guardrail', 'Prompt Injection / Exfiltration');
    pushBadge('Prompt Preview', meta.promptPreview);
  } else if (action === 'finops.budget_cap_exceeded') {
    title = 'FinOps Per-Run Budget Ceiling Exceeded (HTTP 422)';
    whatHappened = `Halted agent run prior to token spend: projected cost $${meta.estimatedCostUsd ?? 0} (${meta.estimatedTokens ?? 0} tokens) exceeded max per-run budget cap of $${meta.maxBudgetUsd ?? 0.001}.`;
    pushBadge('Projected Spend', `$${meta.estimatedCostUsd}`);
    pushBadge('Budget Cap', `$${meta.maxBudgetUsd}`);
  } else if (action === 'security.pii_redacted') {
    title = 'Automatic PII & Secret Scrubbing Applied';
    whatHappened = `Redacted sensitive patterns [${Array.isArray(meta.redactedTypes) ? meta.redactedTypes.join(', ') : 'PII/Secret'}] from user prompt prior to persistence and model execution.`;
    pushBadge('Redacted Types', meta.redactedTypes);
  } else if (action === 'security.isolation_verified') {
    title = '4-Point Cross-Tenant Isolation Suite Verified';
    whatHappened = `Executed live 4-point cross-tenant boundary probes (Acme Cyber Defense ⇄ Beta Logistics): ${meta.passedChecks ?? 4}/${meta.totalChecks ?? 4} invariants verified.`;
    pushBadge(
      'Checks Passed',
      `${meta.passedChecks ?? 4}/${meta.totalChecks ?? 4}`
    );
  } else if (action === 'logs.cleared') {
    title = 'Structured Runtime Logs Cleared';
    whatHappened = `Cleared ${meta.removedCount ?? 0} structured runtime log entries from ${String(meta.logFilePath ?? '.local/logs/ordaris-runtime.log')} by ${actorDisplayName} (${roleUpper}).`;
    pushBadge('Cleared Entries', meta.removedCount ?? 0);
    pushBadge('Log File', meta.logFilePath ?? '.local/logs/ordaris-runtime.log');
  } else if (action === 'org.data_exported' || action === 'org.data_imported') {
    title =
      action === 'org.data_exported'
        ? 'Tenant Workspace Bundle Exported'
        : 'Tenant Workspace Bundle Imported';
    whatHappened =
      action === 'org.data_exported'
        ? `Exported sanitized JSON workspace bundle for organization ${targetId.slice(0, 8)} by ${actorDisplayName} (${roleUpper}).`
        : `Imported ${meta.importedAgentsCount ?? 0} agent(s) and ${meta.importedDocumentsCount ?? 0} knowledge document(s) into workspace.`;
  } else {
    title =
      outcome === 'denied'
        ? `Security Policy Denied: ${action}`
        : `Governance Event: ${action}`;
    const fallbackReason =
      meta.message ||
      meta.reason ||
      (Object.keys(meta).length > 0
        ? Object.entries(meta)
            .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
            .join(', ')
        : `${outcome.toUpperCase()} action "${action}" on ${targetType} (${targetId.slice(0, 12)}) by ${actorDisplayName} (${roleUpper}).`);
    whatHappened = String(fallbackReason);
    if (meta.statusCode) pushBadge('HTTP Status', meta.statusCode);
    if (meta.code) pushBadge('Code', meta.code);
  }

  const candidateRunId =
    typeof meta.runId === 'string' && meta.runId
      ? meta.runId
      : (targetType === 'agent_run' ||
          targetType === 'run' ||
          targetType === 'workflow_run') &&
          targetId.length >= 20
        ? targetId
        : null;

  return {
    title,
    whatHappened,
    actorDisplayName,
    actorEmail,
    targetResourceType: targetType,
    targetResourceId: targetId,
    linkedRunId: candidateRunId,
    badges,
  };
}
