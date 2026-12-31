import React from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, X } from 'lucide-react';

export interface NotificationToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
  details: string;
  timestamp: string;
  orgName: string;
  role: string;
  engine: string;
}

export interface TopNotificationToastProps {
  toast: NotificationToastItem;
  expanded: boolean;
  paused: boolean;
  onToggleExpanded: () => void;
  onPauseChange: (paused: boolean) => void;
  onDismiss: () => void;
}

export const TopNotificationToast: React.FC<TopNotificationToastProps> = ({
  toast,
  expanded,
  paused,
  onToggleExpanded,
  onPauseChange,
  onDismiss,
}) => (
  <div
    className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-2xl px-4 pointer-events-none"
    role={toast.tone === 'error' ? 'alert' : 'status'}
    aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
    aria-atomic="true"
  >
    {/* biome-ignore lint/a11y/noStaticElementInteractions: hover pauses toast auto-dismiss timer */}
    <div
      onMouseEnter={() => onPauseChange(true)}
      onMouseLeave={() => onPauseChange(false)}
      className={`pointer-events-auto animate-popup-slide-in rounded-2xl border shadow-2xl backdrop-blur-xl overflow-hidden ${
        toast.tone === 'error'
          ? 'bg-zinc-950/95 border-rose-500/60 shadow-rose-950/50'
          : toast.tone === 'success'
            ? 'bg-zinc-950/95 border-emerald-500/60 shadow-emerald-950/50'
            : 'bg-zinc-950/95 border-zinc-400/60 shadow-black/70'
      }`}
    >
      <div className="p-4 sm:px-5 sm:py-4 flex items-start justify-between gap-3.5">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`p-2.5 rounded-xl border shrink-0 mt-0.5 ${
              toast.tone === 'error'
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                : toast.tone === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : 'bg-zinc-100 border-white text-zinc-950'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertTriangle className="w-5 h-5" />
            ) : toast.tone === 'success' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider border ${
                  toast.tone === 'error'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : toast.tone === 'success'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-100 text-zinc-950 border-white'
                }`}
              >
                {toast.tone === 'error'
                  ? 'Security / Policy Guardrail'
                  : toast.tone === 'success'
                    ? 'Verified Execution'
                    : 'Runtime Notification'}
              </span>
              <span className="text-[11px] font-mono text-zinc-400">
                {toast.timestamp}
              </span>
              <span className="text-zinc-600">•</span>
              <span className="text-[11px] font-mono text-zinc-300">
                {toast.orgName}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-mono text-zinc-200">
                {toast.role}
              </span>
            </div>

            <div className="text-sm font-bold text-white leading-snug">
              {toast.message}
            </div>

            <div className="text-xs text-zinc-300 leading-relaxed bg-zinc-900/90 border border-zinc-800 rounded-xl px-3 py-2 font-mono">
              {toast.details}
            </div>

            {expanded && (
              <div className="pt-1.5 grid grid-cols-3 gap-2 text-[11px] font-mono text-zinc-300">
                <div className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800">
                  <span className="text-zinc-500 block text-[10px]">
                    TENANT SCOPE
                  </span>
                  <span>{toast.orgName}</span>
                </div>
                <div className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800">
                  <span className="text-zinc-500 block text-[10px]">
                    RBAC POSTURE
                  </span>
                  <span>{toast.role}</span>
                </div>
                <div className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800">
                  <span className="text-zinc-500 block text-[10px]">
                    ACTIVE ENGINE
                  </span>
                  <span>{toast.engine}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleExpanded}
            className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-mono text-zinc-300 hover:text-white"
          >
            {expanded ? 'Less' : 'Details'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="h-1 w-full bg-zinc-900 overflow-hidden">
        <div
          key={toast.id}
          className={`h-full ${paused ? '' : 'animate-popup-countdown'} ${
            toast.tone === 'error'
              ? 'bg-rose-500'
              : toast.tone === 'success'
                ? 'bg-emerald-500'
                : 'bg-zinc-200'
          }`}
        />
      </div>
    </div>
  </div>
);
