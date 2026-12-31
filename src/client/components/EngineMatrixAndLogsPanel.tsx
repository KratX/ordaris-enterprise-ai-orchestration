import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Search,
  Download,
  Lock,
  RefreshCw,
  Terminal,
  Trash2,
  Key,
  X,
  Copy,
  Check,
  Cpu,
} from 'lucide-react';
import type { ByokProviderStatusItem } from './OrdarisRagAndByokDrawer';

/* ============================================================================
 * REDESIGNED PANEL 5: 3-TIER AI ENGINE RESOLUTION MATRIX + SERVER LOG EXPLORER
 * ============================================================================ */

interface ServerLogEntry {
  id?: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | string;
  component?: string;
  message?: string;
  event: string;
  context?: Record<string, unknown>;
}

interface OrdarisEngineMatrixAndLogsProps {
  sessionId: string;
  activeActorId?: string;
  activeActorRole?: 'owner' | 'admin' | 'developer' | 'viewer';
  activeOrgName?: string;
  providers: ByokProviderStatusItem[];
  selectedEngine: string;
  onSelectEngine: (engine: string) => void;
  onOpenByokDrawer: () => void;
  onWorkspaceRefresh?: () => Promise<void>;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onNotify: (
    message: string,
    tone?: 'success' | 'error' | 'info',
    details?: string
  ) => void;
}

export const OrdarisEngineMatrixAndLogsPanel: React.FC<OrdarisEngineMatrixAndLogsProps> = ({
  sessionId,
  activeActorId,
  activeActorRole = 'owner',
  activeOrgName = 'Acme Cyber Defense',
  providers,
  selectedEngine,
  onSelectEngine,
  onOpenByokDrawer,
  onWorkspaceRefresh,
  apiFetch,
  onNotify,
}) => {
  const [logs, setLogs] = useState<ServerLogEntry[]>([]);
  const [logFilePath, setLogFilePath] = useState<string>('.local/logs/ordaris-runtime.log');
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [logSearch, setLogSearch] = useState<string>('');
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [logsForbiddenReason, setLogsForbiddenReason] = useState<string | null>(null);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [emittingProbe, setEmittingProbe] = useState<boolean>(false);
  const [expandedLogKeys, setExpandedLogKeys] = useState<Record<string, boolean>>({});
  const [expandAllLogs, setExpandAllLogs] = useState<boolean>(false);
  const [showEnvModal, setShowEnvModal] = useState<boolean>(false);
  const [copiedEnv, setCopiedEnv] = useState<boolean>(false);

  const fetchServerLogs = useCallback(
    async (showForbiddenToast = false) => {
      setLoadingLogs(true);
      try {
        const res = await apiFetch('/api/v1/logs?limit=120');
        const json = await res.json();
        if (!res.ok) {
          const reason =
            json?.detail ||
            json?.error?.message ||
            `Role "${activeActorRole.toUpperCase()}" lacks audit.view permission to inspect runtime logs.`;
          setLogs([]);
          setLogsForbiddenReason(reason);
          if (showForbiddenToast) {
            onNotify(
              `Runtime Log Access Blocked (HTTP ${res.status})`,
              'error',
              `${reason} • Logged to Security Audit Ledger.`
            );
            await onWorkspaceRefresh?.();
          }
          return;
        }
        setLogsForbiddenReason(null);
        if (json.data) {
          setLogs(Array.isArray(json.data.entries) ? json.data.entries : []);
          if (json.data.logFilePath) setLogFilePath(json.data.logFilePath);
        }
      } finally {
        setLoadingLogs(false);
      }
    },
    [apiFetch, activeActorRole, onNotify, onWorkspaceRefresh]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally re-fetch logs when persona or engine changes
  useEffect(() => {
    void fetchServerLogs(false);
  }, [fetchServerLogs, activeActorId, selectedEngine]);

  const handleProbeEngineConnection = async (providerId: string) => {
    setTestingProviderId(providerId);
    try {
      const res = await apiFetch('/api/v1/providers/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: providerId }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(
          `Provider Probe Failed (${providerId})`,
          'error',
          json?.detail || json?.error?.message || 'Verification failed'
        );
        return;
      }
      const verified = Boolean(json.data?.verified);
      const msg = String(json.data?.message ?? 'Tested');
      const preview = String(json.data?.outputPreview ?? '');
      onNotify(
        verified
          ? `Verified AI Engine "${providerId}"`
          : `Engine "${providerId}" Requires Session BYOK Key`,
        verified ? 'success' : 'info',
        `${msg}${preview ? ` • "${preview}"` : ''}`
      );
      await onWorkspaceRefresh?.();
      await fetchServerLogs(false);
    } finally {
      setTestingProviderId(null);
    }
  };

  const handleEmitRedactionProbe = async () => {
    setEmittingProbe(true);
    try {
      const res = await apiFetch('/api/v1/logs/emit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          level: 'INFO',
          kind: 'redaction_probe',
          component: 'secret-redactor',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(
          `Emit Telemetry Probe Blocked (HTTP ${res.status})`,
          'error',
          `${json?.detail || 'Requires audit.view permission'} • Logged to Security Audit Ledger.`
        );
        await onWorkspaceRefresh?.();
        return;
      }
      if (Array.isArray(json.data?.entries)) {
        setLogs(json.data.entries);
      } else {
        await fetchServerLogs(false);
      }
      onNotify(
        'Emitted Secret-Redaction Telemetry Probe',
        'success',
        `Verified automatic scrubbing of Bearer tokens and ?api_key= parameters in ${logFilePath}.`
      );
    } finally {
      setEmittingProbe(false);
    }
  };

  const handleClearLogs = async () => {
    const res = await apiFetch('/api/v1/logs/clear', { method: 'POST' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      onNotify(
        `Clear Logs Blocked (HTTP ${res.status})`,
        'error',
        `${json?.detail || 'Requires audit.view permission'} • Active Role: ${activeActorRole.toUpperCase()} • Logged to Security Audit Ledger.`
      );
      await onWorkspaceRefresh?.();
      return;
    }
    await fetchServerLogs(false);
    await onWorkspaceRefresh?.();
    onNotify(
      `Cleared ${json?.data?.removedCount ?? 0} Runtime Log Entries`,
      'info',
      `Purged ${activeOrgName} log buffer and recorded "logs.cleared" event in the Security Audit Ledger.`
    );
  };

  const handleExportLogsJsonl = () => {
    const lines = filteredLogs
      .map((entry) =>
        JSON.stringify({
          timestamp: entry.timestamp,
          level: entry.level.toUpperCase(),
          component: entry.component || 'runtime',
          event: entry.event,
          context: entry.context ?? {},
        })
      )
      .join('\n');
    const blob = new Blob([lines], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ordaris-runtime-logs-${Date.now()}.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(
      `Exported ${filteredLogs.length} Log Entries (.jsonl)`,
      'success',
      `Downloaded sanitized JSONL runtime log bundle from ${logFilePath}.`
    );
  };

  const levelCounts = {
    all: logs.length,
    info: logs.filter((l) => l.level.toLowerCase() === 'info').length,
    warn: logs.filter((l) => l.level.toLowerCase() === 'warn').length,
    error: logs.filter((l) => l.level.toLowerCase() === 'error').length,
  };

  const filteredLogs = logs.filter((entry) => {
    if (logLevelFilter !== 'all' && entry.level.toLowerCase() !== logLevelFilter) {
      return false;
    }
    if (!logSearch.trim()) return true;
    const q = logSearch.toLowerCase();
    return (
      entry.event.toLowerCase().includes(q) ||
      (entry.component && entry.component.toLowerCase().includes(q)) ||
      JSON.stringify(entry.context || {}).toLowerCase().includes(q)
    );
  });

  const sessionVaultCount = providers.filter((p) => p.source === 'vault').length;
  const serverEnvCount = providers.filter(
    (p) => (p.provider === 'gemini' || p.provider === 'openrouter') && p.source === 'env'
  ).length;

  const envTemplateText = `# Ordaris Runtime v1.0.0-demo Local Environment Configuration
NODE_ENV=development
PORT=3000
PGLITE_DATA_DIR=.local/ordaris-db
LOG_FILE_PATH=.local/logs/ordaris-runtime.log
DEFAULT_AI_PROVIDER=gemini-free

# Optional Tier-2 Server Cloud AI Keys (Visitors can also use Tier-1 Session BYOK in UI)
GEMINI_API_KEY=
OPENROUTER_API_KEY=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
XAI_API_KEY=`;

  return (
    <div className="space-y-6">
      {/* Part 1: 3-Tier AI Engine Resolution Matrix */}
      <div className="rounded-xl border border-zinc-800/90 border-l-4 border-l-zinc-200 bg-[#111113] p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3.5">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Cpu className="w-5 h-5 text-zinc-200" />
              <span>3-Tier AI Engine Resolution Matrix &amp; Session Isolation</span>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-zinc-100 text-zinc-950 font-bold border border-white">
                Active: {selectedEngine}
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              <code className="text-emerald-300">gemini-free</code> and{' '}
              <code className="text-emerald-300">openrouter-free</code> are always free (with{' '}
              <code className="text-emerald-300">gemini-free</code> as default fallback).{' '}
              <strong>ChatGPT, Claude, and Grok are no longer free</strong> — choosing any of them requires an API key and opens the{' '}
              <strong>Session BYOK Vault</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectEngine('auto')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-mono transition ${
                selectedEngine === 'auto'
                  ? 'bg-white border-white text-zinc-950 font-bold'
                  : 'bg-zinc-950 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>
                {selectedEngine === 'auto'
                  ? '✓ Auto Smart Router (Default: gemini-free)'
                  : 'Use Auto Smart Router'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowEnvModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-mono"
            >
              <Terminal className="w-3.5 h-3.5 text-zinc-300" />
              <span>Local `.env` &amp; `pnpm` Quickstart</span>
            </button>

            <button
              type="button"
              onClick={onOpenByokDrawer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold shadow-sm"
            >
              <Key className="w-3.5 h-3.5" />
              <span>Open Session BYOK Key Vault ({sessionVaultCount}/5)</span>
            </button>
          </div>
        </div>

        {/* 3-Tier Architecture Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#09090B] border border-emerald-500/30 border-l-4 border-l-emerald-500">
            <div className="flex items-center justify-between font-bold text-emerald-300 pb-2 mb-1.5 border-b border-zinc-800/80">
              <span>Tier 1: Session BYOK Vault (RAM)</span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-500/20">
                {sessionVaultCount} configured
              </span>
            </div>
            <p className="text-[11px] text-zinc-300">
              AES-256-GCM encrypted in server memory under session scope{' '}
              <code className="text-emerald-200 font-mono">{sessionId.slice(0, 14)}…</code> with a 2-hour sliding TTL.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#09090B] border border-zinc-700 border-l-4 border-l-zinc-200">
            <div className="flex items-center justify-between font-bold text-zinc-100 pb-2 mb-1.5 border-b border-zinc-800/80">
              <span>Tier 2: Free &amp; Server `.env` Engines</span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-200">
                2 Always Free{serverEnvCount > 0 ? ` • ${serverEnvCount} .env` : ''}
              </span>
            </div>
            <p className="text-[11px] text-zinc-300">
              <code className="text-emerald-300 font-mono">gemini-free</code> (Gemini 3 Flash, default fallback) &amp;{' '}
              <code className="text-emerald-300 font-mono">openrouter-free</code> (Llama 3.3 70B) work out-of-the-box.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#09090B] border border-amber-500/30 border-l-4 border-l-amber-500">
            <div className="flex items-center justify-between font-bold text-amber-300 pb-2 mb-1.5 border-b border-zinc-800/80">
              <span>Paid BYOK Gate (No Longer Free)</span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-500/20">
                ChatGPT • Claude • Grok
              </span>
            </div>
            <p className="text-[11px] text-zinc-300">
              Requires <code className="text-amber-200 font-mono">OPENAI_API_KEY</code>,{' '}
              <code className="text-amber-200 font-mono">ANTHROPIC_API_KEY</code>, or{' '}
              <code className="text-amber-200 font-mono">XAI_API_KEY</code> in your Session BYOK Vault.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] font-mono text-zinc-400">
                <th className="py-2 pr-3">Engine ID &amp; Model</th>
                <th className="py-2 px-3">Tier 1: Session BYOK Vault</th>
                <th className="py-2 px-3">Tier 2: Server `.env` Key</th>
                <th className="py-2 px-3">Availability &amp; Requirement</th>
                <th className="py-2 px-3">Active Resolution Tier</th>
                <th className="py-2 pl-3 text-right">Probe &amp; Selection</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 font-mono">
              {providers.map((p) => {
                const isAlwaysAvailable =
                  p.provider === 'gemini' || p.provider === 'openrouter';
                const engineId = isAlwaysAvailable
                  ? `${p.provider}-free`
                  : p.provider;
                const isDirectSelected =
                  selectedEngine === engineId ||
                  selectedEngine === `${p.provider}-free`;
                const isAutoTarget =
                  selectedEngine === 'auto' && p.provider === 'gemini';
                const isSelected = isDirectSelected || isAutoTarget;
                const hasByokKey = p.source === 'vault';
                const hasServerEnvKey = isAlwaysAvailable && p.source === 'env';
                const isReady = isAlwaysAvailable || hasByokKey;
                const isProbing = testingProviderId === p.provider;
                const verifyMsg =
                  p.lastVerificationMessage || p.lastVerifyMessage || null;
                const verifyOk =
                  p.lastVerificationOk !== null && p.lastVerificationOk !== undefined
                    ? p.lastVerificationOk
                    : p.lastVerifyStatus === 'verified'
                      ? true
                      : p.lastVerifyStatus === 'failed'
                        ? false
                        : null;

                return (
                  <tr key={p.provider} className="text-zinc-200 align-top">
                    <td className="py-3 pr-3">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <span>{p.label}</span>
                        {p.provider === 'gemini' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] uppercase">
                            Default
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {engineId} • {p.modelName}
                      </div>
                      {verifyMsg && (
                        <div
                          className={`mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] ${
                            verifyOk
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          <span>{verifyOk ? '✓' : '⚠'}</span>
                          <span>{verifyMsg}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {hasByokKey ? (
                        <div className="space-y-1">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] inline-block">
                            ✓ {p.maskedPreview}
                          </span>
                          {p.ttlSecondsRemaining ? (
                            <div className="text-[10px] text-emerald-400/80">
                              2h Sliding TTL: {Math.ceil(p.ttlSecondsRemaining / 60)}m left
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-zinc-500 text-[11px]">Not set in session</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {!isAlwaysAvailable ? (
                        <span className="text-amber-300/80 text-[11px]">
                          BYOK Vault Only ({p.envVarName})
                        </span>
                      ) : hasServerEnvKey ? (
                        <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px]">
                          ✓ {p.envVarName}
                        </span>
                      ) : (
                        <span className="text-zinc-300 text-[11px]">
                          Built-In Free ({p.envVarName} optional)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {isAlwaysAvailable ? (
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200 border border-zinc-700 text-[10px]">
                          {p.provider === 'gemini'
                            ? 'Free • Always Available (Default Fallback)'
                            : 'Free • Always Available (Fallback: gemini-free)'}
                        </span>
                      ) : isReady ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">
                          ✓ Key Configured in BYOK Vault (Fallback: gemini-free)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">
                          No Longer Free — Requires {p.envVarName} in BYOK Vault
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          hasByokKey
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : hasServerEnvKey
                              ? 'bg-sky-500/20 text-sky-300'
                              : isAlwaysAvailable
                                ? 'bg-zinc-800 text-zinc-200 border border-zinc-700'
                                : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {hasByokKey
                          ? 'TIER 1: SESSION BYOK'
                          : hasServerEnvKey
                            ? 'TIER 2: SERVER .ENV'
                            : isAlwaysAvailable
                              ? 'FREE • ALWAYS AVAILABLE (GEMINI-FREE DEFAULT)'
                              : 'NO LONGER FREE • KEY REQUIRED (BYOK VAULT)'}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isProbing}
                          onClick={() => handleProbeEngineConnection(p.provider)}
                          className="px-2 py-1 rounded bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-[10px] font-mono inline-flex items-center gap-1.5"
                        >
                          {isProbing ? (
                            <span
                              className="ordaris-fancy-spinner ordaris-fancy-spinner-sm"
                              aria-hidden="true"
                            />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>{isProbing ? 'Probing...' : 'Verify Probe'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectEngine(engineId)}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                            isSelected
                              ? 'bg-white text-zinc-950'
                              : isReady
                                ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                                : 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200'
                          }`}
                        >
                          {isAutoTarget
                            ? '✓ Active (Auto Default)'
                            : isDirectSelected
                              ? '✓ Active Engine'
                              : isReady
                                ? 'Select Engine'
                                : '🔑 Requires Key (Open BYOK Vault)'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Part 2: Structured Server Log Explorer */}
      <div className="rounded-xl border border-zinc-800/90 border-l-4 border-l-emerald-500 bg-[#111113] p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3.5">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Terminal className="w-5 h-5 text-emerald-400" />
              <span>Structured JSONL Runtime Log Explorer</span>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-zinc-800 text-zinc-300">
                {logFilePath}
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Streams tenant-isolated server telemetry, AI provider probes, secret-redaction checks, and RBAC security denials written to{' '}
              <code className="text-zinc-300">{logFilePath}</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEmitRedactionProbe}
              disabled={emittingProbe}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-mono"
            >
              {emittingProbe ? (
                <span
                  className="ordaris-fancy-spinner ordaris-fancy-spinner-sm"
                  aria-hidden="true"
                />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {emittingProbe ? 'Emitting...' : '+ Emit Redaction Probe'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setExpandAllLogs((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-mono"
            >
              <span>
                {expandAllLogs ? 'Collapse Payloads' : 'Expand All Payloads'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportLogsJsonl}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-mono disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-zinc-300" />
              <span>Export JSONL</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchServerLogs(true)}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-mono"
            >
              {loadingLogs ? (
                <span
                  className="ordaris-fancy-spinner ordaris-fancy-spinner-sm"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleClearLogs}
              title="Requires Owner role (org.delete permission). Clicking as Admin/Developer/Viewer tests the live 403 RBAC guard."
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-mono"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {activeActorRole === 'owner'
                  ? 'Clear Logs'
                  : 'Clear Logs (Test 403 org.delete)'}
              </span>
            </button>
          </div>
        </div>

        {/* Zero-Trust RBAC Guard Banner when Developer or Viewer views Log Explorer */}
        {logsForbiddenReason && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-bold text-amber-300 flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                <span>
                  Zero-Trust RBAC `audit.view` Guard Enforced for Role `{activeActorRole.toUpperCase()}`
                </span>
              </div>
              <p className="text-zinc-300">
                {logsForbiddenReason} Switch the top-right persona selector to{' '}
                <strong className="text-white">Owner</strong> or{' '}
                <strong className="text-white">Admin</strong> to inspect live server logs, or click the button to record a live HTTP 403 denial in the Security Audit Ledger.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchServerLogs(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-mono font-bold text-xs"
            >
              Test Live 403 `audit.view`
            </button>
          </div>
        )}

        {/* Log Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-zinc-950 p-1 border border-zinc-800 text-xs font-mono">
            {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLogLevelFilter(lvl)}
                className={`px-3 py-1 rounded-md uppercase transition-all ${
                  logLevelFilter === lvl
                    ? 'bg-white text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {lvl} ({levelCounts[lvl]})
              </button>
            ))}
          </div>

          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Search component, event, or payload..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-200 font-mono"
            />
          </div>
        </div>

        <div className="rounded-xl bg-[#09090B] border border-zinc-800 p-3 max-h-96 overflow-y-auto space-y-2.5 font-mono text-xs">
          {filteredLogs.length === 0 ? (
            <div className="py-6 text-center text-zinc-500">
              {logsForbiddenReason
                ? `Runtime logs hidden for role "${activeActorRole.toUpperCase()}" (requires audit.view permission).`
                : 'No structured runtime log entries match the active filter.'}
            </div>
          ) : (
            filteredLogs.map((entry, idx) => {
              const rowKey = entry.id || `${entry.timestamp}-${idx}`;
              const hasContext =
                entry.context && Object.keys(entry.context).length > 0;
              const isExpanded =
                expandAllLogs || Boolean(expandedLogKeys[rowKey]);
              const levelBorder =
                entry.level === 'error'
                  ? 'border-l-rose-500'
                  : entry.level === 'warn'
                    ? 'border-l-amber-500'
                    : 'border-l-emerald-500';

              return (
                <div
                  key={rowKey}
                  className={`p-3 rounded-xl bg-[#111113] border border-zinc-800/80 border-l-4 ${levelBorder} space-y-2`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-bold ${
                          entry.level === 'error'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : entry.level === 'warn'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {entry.level}
                      </span>
                      {entry.component && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-200 text-[10px]">
                          [{entry.component}]
                        </span>
                      )}
                      <span className="text-[10px] text-zinc-500">
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </span>
                      <span className="font-bold text-white">
                        {entry.message || entry.event}
                      </span>
                    </div>

                    {hasContext && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogKeys((prev) => ({
                            ...prev,
                            [rowKey]: !prev[rowKey],
                          }))
                        }
                        className="px-2 py-0.5 rounded bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-300"
                      >
                        {isExpanded ? 'Hide Context ▴' : 'Context JSON ▾'}
                      </button>
                    )}
                  </div>

                  {hasContext && isExpanded && (
                    <pre className="p-2.5 rounded bg-zinc-950 border border-zinc-800 text-[11px] text-emerald-300 overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(entry.context, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Collapsible Local .env & pnpm Quickstart Modal */}
      {showEnvModal && (
        <div className="fixed inset-0 z-50 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Local `.env` Template &amp; `pnpm` CLI Quickstart
                </h3>
                <p className="text-xs text-zinc-400">
                  Zero cloud keys required to boot — PGlite and `gemini-free` work out-of-the-box.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEnvModal(false)}
                className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <pre className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-emerald-300 overflow-x-auto">
                {envTemplateText}
              </pre>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(envTemplateText);
                  setCopiedEnv(true);
                  setTimeout(() => setCopiedEnv(false), 2000);
                }}
                className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-mono flex items-center gap-1"
              >
                {copiedEnv ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedEnv ? 'Copied' : 'Copy .env'}</span>
              </button>
            </div>

            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-300 space-y-1">
              <div className="text-zinc-400"># Run locally with pnpm:</div>
              <div>pnpm install</div>
              <div>pnpm seed</div>
              <div>pnpm dev</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

