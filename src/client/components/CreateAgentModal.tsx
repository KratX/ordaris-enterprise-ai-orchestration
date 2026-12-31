import React from 'react';
import { X } from 'lucide-react';

export type AllowedDraftToolId = 'calculator' | 'knowledge_search';

export interface CreateAgentModalProps {
  orgName: string;
  name: string;
  slug: string;
  prompt: string;
  tools: AllowedDraftToolId[];
  creating: boolean;
  onNameChange: (val: string) => void;
  onSlugChange: (val: string) => void;
  onPromptChange: (val: string) => void;
  onToggleTool: (toolId: AllowedDraftToolId) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const CreateAgentModal: React.FC<CreateAgentModalProps> = ({
  orgName,
  name,
  slug,
  prompt,
  tools,
  creating,
  onNameChange,
  onSlugChange,
  onPromptChange,
  onToggleTool,
  onSubmit,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
    <form
      onSubmit={onSubmit}
      className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <h3 className="text-sm font-bold text-white">
          Create Governed Agent Draft ({orgName})
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="text-zinc-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3 text-xs">
        <div>
          <label htmlFor="create-agent-name" className="block text-zinc-300 mb-1">
            Agent Name
          </label>
          <input
            id="create-agent-name"
            type="text"
            required
            value={name}
            onChange={(e) => {
              onNameChange(e.target.value);
              if (!slug) {
                onSlugChange(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '')
                );
              }
            }}
            placeholder="e.g. Zero-Trust Threat Response Copilot"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label htmlFor="create-agent-slug" className="block text-zinc-300 mb-1">
            Agent Slug
          </label>
          <input
            id="create-agent-slug"
            type="text"
            required
            value={slug}
            onChange={(e) => onSlugChange(e.target.value)}
            placeholder="e.g. zero-trust-copilot"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 font-mono text-white"
          />
        </div>

        <div>
          <label htmlFor="create-agent-prompt" className="block text-zinc-300 mb-1">
            Draft System Prompt
          </label>
          <textarea
            id="create-agent-prompt"
            rows={3}
            required
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 font-mono text-white"
          />
        </div>

        <div>
          <span className="block text-zinc-300 mb-1.5">
            ToolGateway Allowlist (`draftToolAllowlist`)
          </span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                {
                  id: 'calculator',
                  label: 'calculator (Safe Math Parser)',
                },
                {
                  id: 'knowledge_search',
                  label: 'knowledge_search (Hybrid RAG)',
                },
              ] as const
            ).map((tool) => {
              const checked = tools.includes(tool.id);
              return (
                <label
                  key={tool.id}
                  className={`px-3 py-2 rounded-lg border text-xs font-mono flex items-center gap-2 cursor-pointer transition ${
                    checked
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleTool(tool.id)}
                    className="accent-emerald-500"
                  />
                  <span>{tool.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs text-zinc-300"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={creating}
          className="px-4 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-xs font-bold text-zinc-950 inline-flex items-center gap-1.5"
        >
          {creating && (
            <span
              className="ordaris-fancy-spinner ordaris-fancy-spinner-sm"
              aria-hidden="true"
            />
          )}
          <span>{creating ? 'Creating...' : 'Create Agent'}</span>
        </button>
      </div>
    </form>
  </div>
);
