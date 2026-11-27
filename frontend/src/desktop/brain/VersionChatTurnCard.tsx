import React from 'react';
import { Check, Cpu, RotateCcw } from 'lucide-react';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import type { GadgetVersionSnapshot } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';

export interface VersionChatTurnCardProps {
  entry: GadgetVersionSnapshot;
  fallbackGadget: GadgetSpec;
  currentVersion: number;
  theme: OsThemeMode;
  disabled?: boolean;
  onSelectVersion?: (version: number) => void;
}

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const VersionChatTurnCard: React.FC<VersionChatTurnCardProps> = ({
  entry,
  fallbackGadget,
  currentVersion,
  theme,
  disabled = false,
  onSelectVersion,
}) => {
  const isLight = theme === 'light';
  const isActive = entry.version === currentVersion;
  const specSnap = entry.spec ?? fallbackGadget;
  const nanoCount = specSnap.nanoTasks?.length ?? 0;
  const masterCount = specSnap.masterTasks?.length ?? 0;
  const note =
    entry.assistantNote ||
    specSnap.architectSummary?.taughtToNano ||
    `${specSnap.title} compiled cleanly.`;

  return (
    <>
      {entry.userPrompt ? (
        <div
          data-testid={`brain-chat-user-v${entry.version}`}
          className={`ml-5 rounded-xl border p-2.5 text-xs ${
            isLight
              ? 'border-emerald-600/25 bg-emerald-50/80 text-[#0F172A]'
              : 'border-emerald-500/30 bg-emerald-500/12 text-zinc-100'
          }`}
        >
          <div className="mb-1 flex items-center justify-between text-[10px] opacity-75">
            <span className="font-semibold">You</span>
            <span className="font-mono">{formatShortTime(entry.createdAt)}</span>
          </div>
          <p className="whitespace-pre-wrap leading-relaxed">{entry.userPrompt}</p>
        </div>
      ) : null}

      <div
        data-testid={`brain-chat-version-card-v${entry.version}`}
        className={`mr-2 rounded-xl border p-2.5 text-xs transition ${
          isActive
            ? isLight
              ? 'border-emerald-600/40 bg-emerald-50/40'
              : 'border-emerald-500/40 bg-emerald-500/[0.07]'
            : isLight
              ? 'border-slate-900/10 bg-slate-50/70'
              : 'border-white/[0.07] bg-[#141821]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                isActive
                  ? isLight
                    ? 'border-emerald-600/40 bg-emerald-600/15 text-[#065F46]'
                    : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                  : isLight
                    ? 'border-slate-900/12 bg-white text-slate-700'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300'
              }`}
            >
              v{entry.version}
            </span>
            <span className="font-semibold">{specSnap.title}</span>
          </div>

          {isActive ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                isLight ? 'bg-emerald-600/15 text-[#059669]' : 'bg-emerald-500/18 text-emerald-300'
              }`}
            >
              <Check size={10} strokeWidth={1.8} />
              <span>Active</span>
            </span>
          ) : onSelectVersion ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelectVersion(entry.version)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition disabled:opacity-50 ${
                isLight
                  ? 'border-slate-900/15 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/10'
              }`}
            >
              <RotateCcw size={10} strokeWidth={1.6} />
              <span>Restore v{entry.version}</span>
            </button>
          ) : null}
        </div>

        <p className={`mt-1.5 text-[11.5px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-zinc-300'}`}>
          {note}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <span
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
              isLight
                ? 'border-emerald-600/25 bg-white text-[#059669]'
                : 'border-emerald-500/25 bg-black/25 text-emerald-300'
            }`}
          >
            <Cpu size={10} strokeWidth={1.5} />
            <span>{nanoCount} Local Nano ($0.00)</span>
          </span>
          {masterCount > 0 && (
            <span
              className={`rounded border px-1.5 py-0.5 ${
                isLight
                  ? 'border-amber-600/25 bg-white text-[#92400E]'
                  : 'border-amber-500/25 bg-black/25 text-amber-200'
              }`}
            >
              {masterCount} Cloud Master
            </span>
          )}
        </div>
      </div>
    </>
  );
};
