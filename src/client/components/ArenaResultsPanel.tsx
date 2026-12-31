import React from 'react';
import { Columns } from 'lucide-react';
import { getRunStatusTextTone, type RunRecord } from '../lib/runtime-helpers';

export interface ArenaComparisonResult {
  leftEngine: string;
  rightEngine: string;
  leftDurationMs: number;
  rightDurationMs: number;
  leftRun: RunRecord | null;
  rightRun: RunRecord | null;
}

export interface ArenaResultsPanelProps {
  arenaResultRef: React.RefObject<HTMLDivElement | null>;
  result: ArenaComparisonResult;
  differences: { leftOnly: string[]; rightOnly: string[] };
  onClose: () => void;
}

export const ArenaResultsPanel: React.FC<ArenaResultsPanelProps> = ({
  arenaResultRef,
  result,
  differences,
  onClose,
}) => (
  <div
    ref={arenaResultRef}
    className="ordaris-arena-result bg-[#111113] border border-zinc-700 rounded-xl p-5 space-y-4"
  >
    <div className="flex items-center justify-between">
      <h3
        data-result-heading
        tabIndex={-1}
        className="text-sm sm:text-base font-bold text-white flex items-center gap-2"
      >
        <Columns className="w-4 h-4 text-zinc-200" />
        <span>
          2-Engine Arena Side-by-Side Comparison ({result.leftEngine} vs{' '}
          {result.rightEngine})
        </span>
      </h3>
      <button
        type="button"
        onClick={onClose}
        className="text-xs text-zinc-300 hover:text-white px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800"
      >
        Close Arena
      </button>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="p-4 rounded-lg bg-[#09090B] border border-zinc-800 space-y-2">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
          <span className="font-semibold text-white">{result.leftEngine}</span>
          <span className="text-zinc-400">
            {result.leftDurationMs} ms · {result.leftRun?.totalTokens ?? 0} tok
          </span>
        </div>
        <div
          className={`text-[10px] font-mono uppercase tracking-wider ${
            result.leftRun
              ? getRunStatusTextTone(result.leftRun.status)
              : 'text-amber-300'
          }`}
        >
          {result.leftRun?.status ?? 'No run returned'}
        </div>
        <div className="text-xs sm:text-sm text-zinc-100 whitespace-pre-wrap leading-relaxed min-h-64 max-h-[60vh] overflow-y-auto">
          {result.leftRun?.finalOutput ||
            result.leftRun?.errorMessage ||
            'No output returned'}
        </div>
      </div>
      <div className="p-4 rounded-lg bg-[#09090B] border border-zinc-800 space-y-2">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
          <span className="font-semibold text-cyan-300">{result.rightEngine}</span>
          <span className="text-zinc-400">
            {result.rightDurationMs} ms · {result.rightRun?.totalTokens ?? 0} tok
          </span>
        </div>
        <div
          className={`text-[10px] font-mono uppercase tracking-wider ${
            result.rightRun
              ? getRunStatusTextTone(result.rightRun.status)
              : 'text-amber-300'
          }`}
        >
          {result.rightRun?.status ?? 'No run returned'}
        </div>
        <div className="text-xs sm:text-sm text-zinc-100 whitespace-pre-wrap leading-relaxed min-h-64 max-h-[60vh] overflow-y-auto">
          {result.rightRun?.finalOutput ||
            result.rightRun?.errorMessage ||
            'No output returned'}
        </div>
      </div>
    </div>
    <details className="border-t border-zinc-800 pt-3">
      <summary className="cursor-pointer text-xs text-zinc-300 hover:text-white">
        Differences · {differences.leftOnly.length + differences.rightOnly.length}{' '}
        unique{' '}
        {differences.leftOnly.length + differences.rightOnly.length === 1
          ? 'line'
          : 'lines'}
      </summary>
      {differences.leftOnly.length + differences.rightOnly.length === 0 ? (
        <p className="mt-3 text-xs text-zinc-400">
          No line-level differences found.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            { engine: result.leftEngine, lines: differences.leftOnly },
            { engine: result.rightEngine, lines: differences.rightOnly },
          ].map(({ engine, lines }) => (
            <div
              key={engine}
              className="min-w-0 border-l-2 border-amber-400/70 pl-3"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
                Only in {engine}
              </div>
              {lines.length ? (
                <ul className="mt-2 space-y-1.5">
                  {lines.map((line, index) => (
                    <li
                      key={`${index}-${line}`}
                      className="text-xs text-zinc-200 whitespace-pre-wrap break-words"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-zinc-500">No unique lines.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </details>
  </div>
);
