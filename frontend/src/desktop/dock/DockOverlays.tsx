import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Terminal, X } from 'lucide-react';
import type { GlobalCodeModeResult } from '../../ai/hybridEngine';
import { CLOUD_JOB_PROGRESS_EVENT, type CloudJobProgressInfo } from '../../api/creditsAiClient';
import type { CompilePhase } from '../CommandDock';

const COMPILE_STAGE_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Stage 1/3 · Designing Hybrid UI & Deterministic JS',
  2: 'Stage 2/3 · Locking 3B Gemini Nano JSON Grammar',
  3: 'Stage 3/3 · Mounting Isolated Sandbox & Registering Tools',
};

export interface DockOverlaysProps {
  compilePhase: CompilePhase;
  receipt: GlobalCodeModeResult | null;
  errorText: string | null;
  isLight: boolean;
  onDismissReceipt: () => void;
  onDismissError: () => void;
}

export const DockOverlays: React.FC<DockOverlaysProps> = ({
  compilePhase,
  receipt,
  errorText,
  isLight,
  onDismissReceipt,
  onDismissError,
}) => {
  const [compileStage, setCompileStage] = useState<1 | 2 | 3>(1);
  const [jobProgress, setJobProgress] = useState<CloudJobProgressInfo | null>(null);

  useEffect(() => {
    if (compilePhase !== 'architecting') {
      setCompileStage(1);
      setJobProgress(null);
      return undefined;
    }

    setCompileStage(1);
    const stage2Timer = setTimeout(() => setCompileStage(2), 2200);
    const stage3Timer = setTimeout(() => setCompileStage(3), 4800);
    const onJobProgress = (ev: Event) => {
      const detail = (ev as CustomEvent<CloudJobProgressInfo>).detail;
      if (detail) setJobProgress(detail);
    };
    window.addEventListener(CLOUD_JOB_PROGRESS_EVENT, onJobProgress);

    return () => {
      clearTimeout(stage2Timer);
      clearTimeout(stage3Timer);
      window.removeEventListener(CLOUD_JOB_PROGRESS_EVENT, onJobProgress);
    };
  }, [compilePhase]);

  return (
    <>
      {compilePhase !== 'idle' && (
        <div
          role="status"
          data-testid="compile-progress-overlay"
          className={`pointer-events-auto mb-2.5 flex w-full max-w-2xl flex-col gap-2 rounded-xl border px-4 py-2.5 text-xs shadow-2xl backdrop-blur-2xl ${
            isLight
              ? 'border-slate-900/[0.12] bg-white/96 text-[#0F172A]'
              : 'border-white/[0.12] bg-[#12141A]/96 text-zinc-100'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            {compilePhase === 'architecting' ? (
              <div
                className={`flex items-center gap-2.5 ${
                  isLight ? 'text-[#D97706]' : 'text-amber-200'
                }`}
              >
                <Loader2
                  size={14}
                  strokeWidth={1.5}
                  className={`animate-spin ${isLight ? 'text-[#D97706]' : 'text-amber-400'}`}
                />
                <span data-testid="compile-stage-label" className="font-medium">
                  {COMPILE_STAGE_LABELS[compileStage]}
                </span>
              </div>
            ) : (
              <div
                className={`flex items-center gap-2.5 ${
                  isLight ? 'text-[#059669]' : 'text-emerald-200'
                }`}
              >
                <CheckCircle2
                  size={14}
                  strokeWidth={1.5}
                  className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
                />
                <span data-testid="compile-stage-label" className="font-medium">
                  Mounted on Desktop — Ready to Run Locally for $0.00
                </span>
              </div>
            )}
            <span
              className={`font-mono text-[10.5px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}
            >
              {compilePhase === 'architecting'
                ? jobProgress
                  ? `${jobProgress.assignedModelId} · ${Math.max(1, Math.round(jobProgress.elapsedMs / 1000))}s`
                  : 'ONLY_IN_CLOUD'
                : 'PREFER_ON_DEVICE'}
            </span>
          </div>

          <div
            data-testid="compile-stage-bar"
            className="grid grid-cols-3 gap-1.5"
            aria-hidden="true"
          >
            {[1, 2, 3].map((step) => {
              const isDone = compilePhase === 'mounted';
              const isActive = compilePhase === 'architecting' && step <= compileStage;
              const segCls = isDone
                ? 'bg-emerald-500'
                : isActive
                  ? isLight
                    ? 'bg-amber-500'
                    : 'bg-amber-400'
                  : isLight
                    ? 'bg-slate-200'
                    : 'bg-white/10';
              return (
                <span
                  key={step}
                  data-testid={`compile-stage-segment-${step}`}
                  className={`h-1 rounded-full transition-colors ${segCls}`}
                />
              );
            })}
          </div>
        </div>
      )}

      {receipt && (
        <div
          role="region"
          aria-label="Code Mode Execution Receipt"
          className={`pointer-events-auto mb-2.5 w-full max-w-2xl rounded-xl border p-3.5 text-xs shadow-2xl backdrop-blur-2xl ${
            isLight
              ? 'border-slate-900/[0.12] bg-white/98 text-[#0F172A]'
              : 'border-white/[0.12] bg-[#12141A]/96 text-zinc-200'
          }`}
        >
          <div
            className={`flex items-center justify-between gap-2 border-b pb-2 ${
              isLight ? 'border-slate-900/[0.08]' : 'border-white/[0.08]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Terminal
                size={13}
                strokeWidth={1.5}
                className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
              />
              <span className="font-semibold">OS Command Execution Receipt</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] ${
                  isLight
                    ? 'bg-emerald-600/12 text-[#059669]'
                    : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {receipt.latencyMs}ms
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissReceipt}
              className={`flex h-5 w-5 items-center justify-center rounded ${
                isLight
                  ? 'text-[#475569] hover:bg-slate-200/70 hover:text-[#0F172A]'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
              }`}
              aria-label="Dismiss execution receipt"
            >
              <X size={12} strokeWidth={1.5} />
            </button>
          </div>

          <p className="mt-2 text-xs">{receipt.planSummary}</p>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] uppercase tracking-wider text-slate-500">
              Matched Tools:
            </span>
            {receipt.matchedTools.map((name) => (
              <span
                key={name}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
                  isLight
                    ? 'border-slate-900/10 bg-slate-50 text-sky-700'
                    : 'border-white/10 bg-[#171A22] text-sky-300'
                }`}
              >
                {name}
              </span>
            ))}
          </div>

          <pre
            className={`mt-2 max-h-28 overflow-auto rounded-md border p-2 font-mono text-[11px] ${
              isLight
                ? 'border-slate-900/[0.08] bg-slate-50 text-[#047857]'
                : 'border-white/[0.06] bg-[#090A0D] text-emerald-200'
            }`}
          >
            {JSON.stringify(receipt.output, null, 2)}
          </pre>
        </div>
      )}

      {errorText && (
        <div
          role="alert"
          className={`pointer-events-auto mb-2 flex w-full max-w-2xl items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs shadow-xl ${
            isLight
              ? 'border-red-500/35 bg-red-50 text-red-800'
              : 'border-red-500/35 bg-[#191114]/95 text-red-200'
          }`}
        >
          <span className="truncate">{errorText}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="rounded border border-red-400/30 px-2 py-0.5 text-[11px] hover:bg-red-500/15"
          >
            Dismiss
          </button>
        </div>
      )}
    </>
  );
};
