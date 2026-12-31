/**
 * Shared client runtime types, persona directory, run-phase formatters,
 * and CSPRNG demo session token helpers (`src/client/lib/runtime-helpers.ts`).
 *
 * Extracted from `src/App.tsx` to keep the root operator console smaller and easier to maintain.
 */

export type DemoPersonaId =
  | 'acme-owner'
  | 'acme-admin'
  | 'acme-dev'
  | 'acme-viewer'
  | 'beta-owner'
  | 'beta-admin'
  | 'beta-dev'
  | 'beta-viewer';

export interface PersonaOption {
  id: DemoPersonaId;
  label: string;
  orgName: string;
  orgSlug: string;
  role: 'owner' | 'admin' | 'developer' | 'viewer';
  permissionsCount: number;
}

export const PERSONA_OPTIONS: PersonaOption[] = [
  {
    id: 'acme-owner',
    label: 'Acme Owner (Elena Vance)',
    orgName: 'Acme Cyber Defense',
    orgSlug: 'acme-cyber-defense',
    role: 'owner',
    permissionsCount: 28,
  },
  {
    id: 'acme-admin',
    label: 'Acme Admin (Marcus Sterling)',
    orgName: 'Acme Cyber Defense',
    orgSlug: 'acme-cyber-defense',
    role: 'admin',
    permissionsCount: 26,
  },
  {
    id: 'acme-dev',
    label: 'Acme Developer (Priya Nair)',
    orgName: 'Acme Cyber Defense',
    orgSlug: 'acme-cyber-defense',
    role: 'developer',
    permissionsCount: 18,
  },
  {
    id: 'acme-viewer',
    label: 'Acme Viewer (Devon Brooks)',
    orgName: 'Acme Cyber Defense',
    orgSlug: 'acme-cyber-defense',
    role: 'viewer',
    permissionsCount: 9,
  },
  {
    id: 'beta-owner',
    label: 'Beta Owner (Soren Lindqvist)',
    orgName: 'Beta Global Logistics',
    orgSlug: 'beta-logistics',
    role: 'owner',
    permissionsCount: 28,
  },
  {
    id: 'beta-admin',
    label: 'Beta Admin (Hana Takahashi)',
    orgName: 'Beta Global Logistics',
    orgSlug: 'beta-logistics',
    role: 'admin',
    permissionsCount: 26,
  },
  {
    id: 'beta-dev',
    label: 'Beta Developer (Lucas Morales)',
    orgName: 'Beta Global Logistics',
    orgSlug: 'beta-logistics',
    role: 'developer',
    permissionsCount: 18,
  },
  {
    id: 'beta-viewer',
    label: 'Beta Viewer (Claire Dupont)',
    orgName: 'Beta Global Logistics',
    orgSlug: 'beta-logistics',
    role: 'viewer',
    permissionsCount: 9,
  },
];

export interface AgentRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  draftSystemPrompt: string;
  draftToolAllowlist: string[];
  latestVersionNumber?: number;
}

export interface AgentVersionRecord {
  id: string;
  agentId: string;
  versionNumber: number;
  configHash: string;
  systemPrompt: string;
  toolAllowlist: string[];
  publishedAt: string;
}

export interface RunRecord {
  id: string;
  agentId: string;
  agentVersionId: string;
  status: string;
  inputPrompt: string;
  finalOutput: string | null;
  errorMessage: string | null;
  totalTokens: number;
  estimatedCostMicrodollars: number;
  createdAt: string;
}

export interface RunDetailStep {
  id: string;
  stepIndex: number;
  stepType: string;
  toolName?: string | null;
  status: string;
  inputPayload?: Record<string, unknown>;
  outputPayload?: Record<string, unknown>;
  citations?: Array<{
    chunkId?: string;
    documentId?: string;
    documentTitle?: string;
    excerpt?: string;
    score?: number;
  }>;
  promptTokens?: number;
  completionTokens?: number;
  durationMs?: number;
  errorMessage?: string | null;
  startedAt: string;
}

export interface RunDetailEvent {
  id: string;
  sequenceNumber: number;
  eventType: string;
  payloadJson: Record<string, unknown>;
  createdAt: string;
}

export interface RunInspection {
  run: RunRecord;
  steps: RunDetailStep[];
  events: RunDetailEvent[];
}

export interface StudioProgressRun {
  id: string;
  engine: string;
  status: string;
  phase: string;
  stepCount: number;
  toolCount: number;
}

export interface SystemDiagnosticsData {
  collectedAt: string;
  version: string;
  database: {
    engine: string;
    dataDir: string;
    totalRows: number;
    tables: Record<string, number>;
  };
  workerQueue: {
    pending: number;
    locked: number;
    completed: number;
    deadLetter: number;
  };
}

export function isTerminalRunStatus(status: string): boolean {
  return ['succeeded', 'failed', 'cancelled', 'timed_out'].includes(status);
}

export function getRunStatusTextTone(status: string): string {
  if (status === 'succeeded') return 'text-emerald-400';
  if (['queued', 'running', 'waiting_approval'].includes(status)) return 'text-amber-300';
  return 'text-rose-400';
}

export function describeRunPhase(inspection: RunInspection): string {
  const { run, steps, events } = inspection;
  if (run.status === 'queued') return 'Queued for a worker';
  if (run.status === 'waiting_approval') return 'Waiting for approval';
  if (run.status === 'succeeded') return 'Run complete';
  if (run.status === 'failed') return 'Run failed';
  if (run.status === 'cancelled') return 'Run cancelled';
  if (run.status === 'timed_out') return 'Run timed out';

  const latestEvent = events.length ? events[events.length - 1]?.eventType : undefined;
  if (latestEvent === 'step.model_completed') return 'Model response received';
  if (latestEvent === 'step.tool_failed') return 'Tool step failed';
  if (latestEvent === 'step.tool_completed') {
    const latestTool = [...steps].reverse().find((step) => step.stepType === 'tool_call');
    return latestTool?.toolName ? `${latestTool.toolName} completed` : 'Tool step complete';
  }
  if (steps.some((step) => step.stepType === 'final_answer')) return 'Preparing final response';
  if (steps.some((step) => step.stepType === 'tool_call')) return 'Using agent tools';
  if (steps.some((step) => step.stepType === 'model_turn')) return 'Planning response';
  return 'Starting run';
}

export function getRunRecoveryAdvice(status: string, message: string): string {
  const detail = message.toLowerCase();
  if (status === 'cancelled') return 'Run it again when you are ready.';
  if (status === 'timed_out' || detail.includes('timeout')) {
    return 'Shorten the prompt or reduce the number of tool steps, then retry.';
  }
  if (/permission|policy|role|forbidden|denied/.test(detail)) {
    return 'Check the active role and agent permissions before retrying.';
  }
  if (/api key|provider key|credential|byok|provider/.test(detail)) {
    return 'Configure the provider key in BYOK Vault, then retry.';
  }
  if (/tool|allowlist/.test(detail)) {
    return 'Review the published tool allowlist and retry with an enabled tool.';
  }
  return 'Review the run trace for the failing step, then retry.';
}

export function getExecutionIssueKind(message: string): 'retry' | 'permissions' | 'provider' {
  const detail = message.toLowerCase();
  if (/api key|provider key|credential|byok|provider/.test(detail)) return 'provider';
  if (/permission|policy|role|forbidden|denied|rbac/.test(detail)) return 'permissions';
  return 'retry';
}

export function getArenaLineDifferences(
  left: string,
  right: string
): { leftOnly: string[]; rightOnly: string[] } {
  const leftLines = left.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rightLines = right.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const leftSet = new Set(leftLines);
  const rightSet = new Set(rightLines);
  return {
    leftOnly: [...new Set(leftLines.filter((line) => !rightSet.has(line)))],
    rightOnly: [...new Set(rightLines.filter((line) => !leftSet.has(line)))],
  };
}

let inMemorySessionId: string | null = null;

function generateCryptographicSessionToken(): string {
  const cryptoObj =
    typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    return '';
  }
  const randomBytes = new Uint8Array(16);
  cryptoObj.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `sess_${hex}`;
}

export function getOrCreateDemoSessionId(): string {
  const key = 'ordaris_demo_session_id';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(key);
      if (
        existing &&
        existing.trim().length >= 16 &&
        !existing.includes('ephemeral')
      ) {
        return existing.trim();
      }
    }
  } catch {
    // Ignore storage read error and fall through to CSPRNG token generation
  }

  if (inMemorySessionId) {
    return inMemorySessionId;
  }

  const created = generateCryptographicSessionToken();
  if (!created) {
    // Fail closed when cryptographically secure random generation is unavailable
    return '';
  }

  inMemorySessionId = created;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, created);
    }
  } catch {
    // Keep unique CSPRNG token in memory for this visitor without falling back to a shared static ID
  }
  return created;
}
