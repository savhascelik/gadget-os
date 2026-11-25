import React, { useEffect, useState } from 'react';
import { Cpu, Loader2, SlidersHorizontal } from 'lucide-react';
import { globalNanoScheduler } from '../../ai/localNanoQueue';
import type { UiDictionary } from '../../i18n/en';
import type { NanoStatusKind } from '../MenuBar';

export interface NanoStatusButtonProps {
  nanoStatus: NanoStatusKind;
  warmupPercent: number;
  firebaseReady: boolean;
  isLight: boolean;
  dict: UiDictionary;
  onTriggerWarmup: () => void;
  onOpenSettings: () => void;
}

export const NanoStatusButton: React.FC<NanoStatusButtonProps> = ({
  nanoStatus,
  warmupPercent,
  firebaseReady,
  isLight,
  dict,
  onTriggerWarmup,
  onOpenSettings,
}) => {
  const [queuedCount, setQueuedCount] = useState(() => globalNanoScheduler.getSnapshot().queuedCount);

  useEffect(() => {
    setQueuedCount(globalNanoScheduler.getSnapshot().queuedCount);
    return globalNanoScheduler.subscribe(() => {
      setQueuedCount(globalNanoScheduler.getSnapshot().queuedCount);
    });
  }, []);

  const queueSuffix = queuedCount > 0 ? ` · Queue ${queuedCount}` : '';

  if (nanoStatus === 'warming') {
    return (
      <button
        type="button"
        onClick={onTriggerWarmup}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
          isLight
            ? 'border-emerald-600/35 bg-emerald-600/10 text-[#059669]'
            : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
        }`}
      >
        <Loader2
          size={11}
          strokeWidth={1.5}
          className={`animate-spin ${isLight ? 'text-[#059669]' : 'text-emerald-400'}`}
        />
        <span>
          {dict.menuBar.nanoWarming(warmupPercent)}
          {queueSuffix}
        </span>
      </button>
    );
  }

  if (nanoStatus === 'ready') {
    return (
      <button
        type="button"
        onClick={onTriggerWarmup}
        title={dict.menuBar.warmupAction}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
          isLight
            ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669] hover:bg-emerald-600/15'
            : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-[#059669]' : 'bg-emerald-400'}`}
        />
        <span>On-Device Ready ($0.00){queueSuffix}</span>
      </button>
    );
  }

  if (nanoStatus === 'downloadable') {
    return (
      <button
        type="button"
        onClick={onTriggerWarmup}
        title="Click to download & initialize Chrome Local Gemini Nano ($0.00 runtime)"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
          isLight
            ? 'border-amber-600/35 bg-amber-500/12 text-[#92400E] hover:bg-amber-500/20'
            : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 animate-pulse rounded-full ${
            isLight ? 'bg-[#D97706]' : 'bg-amber-400'
          }`}
        />
        <span>Download Local Nano (1-Click){queueSuffix}</span>
      </button>
    );
  }

  if (nanoStatus === 'fallback' || firebaseReady) {
    return (
      <button
        type="button"
        onClick={onTriggerWarmup}
        title={dict.menuBar.warmupAction}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
          isLight
            ? 'border-sky-600/30 bg-sky-600/10 text-sky-700 hover:bg-sky-600/15'
            : 'border-sky-400/35 bg-sky-400/12 text-sky-200 hover:bg-sky-400/20'
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-sky-600' : 'bg-sky-400'}`} />
        <span>
          {dict.menuBar.nanoFallback}
          {queueSuffix}
        </span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onTriggerWarmup}
        title={dict.menuBar.warmupAction}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
          isLight
            ? 'border-slate-900/12 bg-slate-900/[0.04] text-[#475569] hover:bg-slate-900/[0.08]'
            : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
        }`}
      >
        <Cpu
          size={11}
          strokeWidth={1.5}
          className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
        />
        <span>
          {dict.menuBar.nanoIdle}
          {queueSuffix}
        </span>
      </button>
      <button
        type="button"
        onClick={onOpenSettings}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] transition ${
          isLight
            ? 'border-amber-600/35 bg-amber-500/12 text-[#D97706] hover:bg-amber-500/20'
            : 'border-amber-500/30 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
        }`}
      >
        <SlidersHorizontal size={10} strokeWidth={1.5} />
        <span>AI Preferences</span>
      </button>
    </div>
  );
};
