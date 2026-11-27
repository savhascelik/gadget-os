import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Loader2, MessageSquare, Sparkles } from 'lucide-react';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import type { GadgetVersionSnapshot } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { UiDictionary } from '../../i18n/en';
import { VersionChatTurnCard } from './VersionChatTurnCard';

export interface ArchitectChatPanelProps {
  gadget: GadgetSpec;
  versions: GadgetVersionSnapshot[];
  theme?: OsThemeMode;
  dict: UiDictionary;
  onRefine?: (prompt: string) => Promise<void>;
  isRefining?: boolean;
  isSwitchingVersion?: boolean;
  onSelectVersion?: (version: number) => void;
}

const QUICK_REFINEMENT_SUGGESTIONS = [
  'Add a multi-step Local Nano specialist pipeline with live step progress',
  'Upgrade layout to a sidebar App-Shell with search, filter, and CSV export',
  'Add live $0.00 Nano call telemetry badge and persistent workspace history',
];

export const ArchitectChatPanel: React.FC<ArchitectChatPanelProps> = ({
  gadget,
  versions,
  theme = 'dark',
  dict,
  onRefine,
  isRefining = false,
  isSwitchingVersion = false,
  onSelectVersion,
}) => {
  const isLight = theme === 'light';
  const [refinePrompt, setRefinePrompt] = useState('');
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const streamRef = useRef<HTMLDivElement | null>(null);

  const orderedAscVersions = useMemo(() => {
    if (versions.length === 0) {
      const nanoCount = gadget.nanoTasks?.length ?? 0;
      return [
        {
          version: gadget.version,
          spec: gadget,
          createdAt: '',
          userPrompt: '',
          assistantNote:
            gadget.architectSummary?.taughtToNano ||
            `${gadget.title} · ${nanoCount} Local Nano task${nanoCount === 1 ? '' : 's'}`,
        },
      ];
    }
    return [...versions].sort((a, b) => a.version - b.version);
  }, [gadget, versions]);

  const nextTargetVersion = useMemo(() => {
    const maxV = orderedAscVersions.reduce((acc, v) => Math.max(acc, v.version), gadget.version);
    return maxV + 1;
  }, [gadget.version, orderedAscVersions]);

  useEffect(() => {
    const el = streamRef.current;
    if (el && typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [orderedAscVersions.length, isRefining, pendingPrompt]);

  const submitPrompt = async () => {
    if (!onRefine || !refinePrompt.trim() || isRefining) return;
    const clean = refinePrompt.trim();
    setRefineError(null);
    setPendingPrompt(clean);
    try {
      await onRefine(clean);
      setRefinePrompt('');
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingPrompt(null);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPrompt();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt();
    }
  };

  return (
    <div
      data-testid={`brain-chat-panel-${gadget.slug}`}
      className={`flex h-full min-h-[360px] flex-col rounded-xl border ${
        isLight
          ? 'border-slate-900/10 bg-white text-[#0F172A]'
          : 'border-white/[0.08] bg-[#0E1117] text-zinc-100'
      }`}
    >
      <div
        className={`flex shrink-0 items-center justify-between gap-2 border-b px-3.5 py-2.5 ${
          isLight ? 'border-slate-900/[0.08] bg-slate-50/80' : 'border-white/[0.07] bg-[#131720]'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <MessageSquare size={13} strokeWidth={1.6} className={isLight ? 'text-[#059669]' : 'text-emerald-400'} />
          <span className="text-xs font-semibold tracking-tight">Architect Studio Chat</span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
              isLight ? 'bg-slate-200/80 text-slate-700' : 'bg-white/[0.07] text-zinc-300'
            }`}
          >
            {orderedAscVersions.length} {orderedAscVersions.length === 1 ? 'version' : 'versions'}
          </span>
        </div>
        <span className={`font-mono text-[10px] ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
          1 message = 1 version
        </span>
      </div>

      <div
        ref={streamRef}
        data-testid={`brain-chat-stream-${gadget.slug}`}
        className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3"
      >
        {orderedAscVersions.map((entry) => (
          <VersionChatTurnCard
            key={entry.version}
            entry={entry}
            fallbackGadget={gadget}
            currentVersion={gadget.version}
            theme={theme}
            disabled={isSwitchingVersion || isRefining}
            onSelectVersion={onSelectVersion}
          />
        ))}

        {isRefining && (
          <>
            {pendingPrompt && (
              <div
                className={`ml-5 rounded-xl border p-2.5 text-xs ${
                  isLight
                    ? 'border-emerald-600/25 bg-emerald-50/80 text-[#0F172A]'
                    : 'border-emerald-500/30 bg-emerald-500/12 text-zinc-100'
                }`}
              >
                <div className="mb-1 text-[10px] font-semibold opacity-75">You</div>
                <p className="whitespace-pre-wrap leading-relaxed">{pendingPrompt}</p>
              </div>
            )}
            <div
              role="status"
              className={`mr-2 flex items-center gap-2 rounded-xl border p-3 text-xs ${
                isLight
                  ? 'border-amber-600/30 bg-amber-50/80 text-[#92400E]'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
              }`}
            >
              <Loader2 size={14} strokeWidth={1.6} className="shrink-0 animate-spin" />
              <span>Compiling v{nextTargetVersion} with Cloud Architect...</span>
            </div>
          </>
        )}
      </div>

      {onRefine && (
        <form
          onSubmit={handleFormSubmit}
          className={`shrink-0 border-t p-3 ${
            isLight ? 'border-slate-900/[0.08] bg-slate-50/70' : 'border-white/[0.07] bg-[#12151E]'
          }`}
        >
          <div className="mb-2 flex flex-wrap gap-1">
            {QUICK_REFINEMENT_SUGGESTIONS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isRefining}
                onClick={() => setRefinePrompt(chip)}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] transition disabled:opacity-50 ${
                  isLight
                    ? 'border-slate-900/12 bg-white text-slate-600 hover:border-slate-900/25 hover:text-slate-900'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                }`}
              >
                <Sparkles size={10} strokeWidth={1.5} className="text-emerald-400" />
                <span className="max-w-[190px] truncate">{chip}</span>
              </button>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={refinePrompt}
              onChange={(e) => setRefinePrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isRefining}
              placeholder="Describe changes for the next version (Enter to send, Shift+Enter for new line)..."
              aria-label="Refine Gadget with Cloud Master"
              className={`flex-1 resize-none rounded-lg border px-3 py-2 text-xs leading-relaxed focus:outline-none ${
                isLight
                  ? 'border-slate-900/15 bg-white text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50'
                  : 'border-white/10 bg-[#0B0D12] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400/50'
              }`}
            />
            <button
              type="submit"
              disabled={isRefining || !refinePrompt.trim()}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                isLight
                  ? 'border-amber-600/40 bg-amber-500/12 text-[#92400E] hover:bg-amber-500/20'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
              }`}
            >
              {isRefining ? (
                <>
                  <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />
                  <span>{dict.brainDrawer.recompiling}</span>
                </>
              ) : (
                <>
                  <span>{dict.brainDrawer.refineSubmit}</span>
                  <ArrowUpRight size={13} strokeWidth={1.5} />
                </>
              )}
            </button>
          </div>
          {refineError && (
            <p role="alert" className="mt-1.5 font-mono text-[11px] text-red-500">
              {refineError}
            </p>
          )}
        </form>
      )}
    </div>
  );
};
