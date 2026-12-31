import React from 'react';
import { X } from 'lucide-react';
import type { SystemDiagnosticsData } from '../lib/runtime-helpers';

export interface DiagnosticsModalProps {
  loading: boolean;
  data: SystemDiagnosticsData | null;
  onClose: () => void;
}

export const DiagnosticsModal: React.FC<DiagnosticsModalProps> = ({
  loading,
  data,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
    <div className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            Live PostgreSQL (PGlite) Table Row Counts &amp; Queue Diagnostics
          </h3>
          <p className="text-xs text-zinc-400">
            Real-time `SELECT count(*)` across all 20 relational tables via `GET /api/v1/demo/diagnostics`.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-zinc-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {loading || !data ? (
        <div className="py-10 flex flex-col items-center justify-center gap-3 text-center text-xs text-zinc-300 font-mono">
          <span
            className="ordaris-fancy-spinner ordaris-fancy-spinner-lg text-white"
            aria-hidden="true"
          />
          <span>Querying live PostgreSQL 16 catalogs across 20 tables...</span>
        </div>
      ) : (
        <div className="space-y-3 text-xs font-mono">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
            <span>Engine: {data.database.engine}</span>
            <span className="text-emerald-400 font-bold">
              Total Persisted Rows: {data.database.totalRows}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto">
            {Object.entries(data.database.tables).map(([table, count]) => (
              <div
                key={table}
                className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800"
              >
                <span className="text-zinc-300">{table}</span>
                <span className="text-white font-bold">{count}</span>
              </div>
            ))}
          </div>

          <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between text-[11px]">
            <span>Worker Queue Pending: {data.workerQueue.pending}</span>
            <span>Completed: {data.workerQueue.completed}</span>
            <span>Dead-Letter: {data.workerQueue.deadLetter}</span>
          </div>
        </div>
      )}
    </div>
  </div>
);
