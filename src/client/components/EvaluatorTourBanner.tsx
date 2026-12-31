import React from 'react';
import { ChevronRight, Compass, Key } from 'lucide-react';

export interface EvaluatorTourBannerProps {
  showGuidedTour: boolean;
  setShowGuidedTour: (show: boolean) => void;
  activeTab: 'studio' | 'rag' | 'workflow' | 'governance' | 'engines';
  setActiveTab: (tab: 'studio' | 'rag' | 'workflow' | 'governance' | 'engines') => void;
  onOpenByokDrawer: () => void;
}

export const EvaluatorTourBanner: React.FC<EvaluatorTourBannerProps> = ({
  showGuidedTour,
  setShowGuidedTour,
  activeTab,
  setActiveTab,
  onOpenByokDrawer,
}) => (
  <div className="max-w-[1600px] w-full mx-auto px-5 lg:px-8 pt-5">
    {showGuidedTour ? (
      <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-4 lg:p-5 shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <Compass className="w-4 h-4 text-zinc-200" />
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              Interactive Evaluator Walkthrough — 5-Step Architecture Verification
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowGuidedTour(false)}
            className="text-xs text-zinc-300 hover:text-white font-mono px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800"
          >
            Hide Walkthrough
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3.5 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`text-left p-3.5 rounded-xl border transition ${
              activeTab === 'studio'
                ? 'bg-zinc-900 border-zinc-200 shadow-md'
                : 'bg-[#09090B] hover:bg-zinc-900/70 border-zinc-800'
            }`}
          >
            <div className="font-bold text-white flex items-center justify-between text-xs sm:text-sm">
              <span>1. Agent Studio &amp; Arena</span>
              <ChevronRight className="w-4 h-4 text-zinc-300 shrink-0" />
            </div>
            <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
              Run deterministic tools + RAG citations, or compare 2 engines side-by-side.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rag')}
            className={`text-left p-3.5 rounded-xl border transition ${
              activeTab === 'rag'
                ? 'bg-zinc-900 border-zinc-200 shadow-md'
                : 'bg-[#09090B] hover:bg-zinc-900/70 border-zinc-800'
            }`}
          >
            <div className="font-bold text-white flex items-center justify-between text-xs sm:text-sm">
              <span>2. Hybrid RAG &amp; T-03</span>
              <ChevronRight className="w-4 h-4 text-zinc-300 shrink-0" />
            </div>
            <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
              Inspect FTS + Vector fusion scores and &lt;untrusted_knowledge_context&gt; delimiters.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('workflow')}
            className={`text-left p-3.5 rounded-xl border transition ${
              activeTab === 'workflow'
                ? 'bg-zinc-900 border-zinc-200 shadow-md'
                : 'bg-[#09090B] hover:bg-zinc-900/70 border-zinc-800'
            }`}
          >
            <div className="font-bold text-white flex items-center justify-between text-xs sm:text-sm">
              <span>3. 6-Node DAG &amp; HITL</span>
              <ChevronRight className="w-4 h-4 text-zinc-300 shrink-0" />
            </div>
            <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
              Trigger High-Risk (`150 &gt;= 100`) pauses and approve/reject in the HITL gate.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('governance')}
            className={`text-left p-3.5 rounded-xl border transition ${
              activeTab === 'governance'
                ? 'bg-zinc-900 border-zinc-200 shadow-md'
                : 'bg-[#09090B] hover:bg-zinc-900/70 border-zinc-800'
            }`}
          >
            <div className="font-bold text-white flex items-center justify-between text-xs sm:text-sm">
              <span>4. Evals, FinOps &amp; RBAC</span>
              <ChevronRight className="w-4 h-4 text-zinc-300 shrink-0" />
            </div>
            <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
              Run the 4-Point Cross-Tenant Isolation Verifier &amp; Last-Owner 409 check.
            </p>
          </button>

          <button
            type="button"
            onClick={onOpenByokDrawer}
            className="text-left p-3.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 transition"
          >
            <div className="font-bold text-white flex items-center justify-between text-xs sm:text-sm">
              <span>5. Session BYOK Vault</span>
              <Key className="w-4 h-4 text-amber-400 shrink-0" />
            </div>
            <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
              Zero-disk session-isolated keys for Gemini, OpenRouter, OpenAI, Claude &amp; Grok.
            </p>
          </button>
        </div>
      </div>
    ) : (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowGuidedTour(true)}
          className="text-xs font-mono text-zinc-300 hover:text-white flex items-center gap-1.5"
        >
          <Compass className="w-4 h-4" />
          <span>Show 5-Step Evaluator Walkthrough</span>
        </button>
      </div>
    )}
  </div>
);
