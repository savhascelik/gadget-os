import React from 'react';
import { Cpu, Shield, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { SessionState } from '../../api/types';
import type { FrontendEnv } from '../../config/env';

export interface AiPreferencesPanelProps {
  isLight: boolean;
  cfg: FrontendEnv;
  session?: SessionState | null;
  canUseCarbonModels?: boolean;
}

export const AiPreferencesPanel: React.FC<AiPreferencesPanelProps> = ({
  isLight,
  cfg,
  session = null,
  canUseCarbonModels = false,
}) => {
  const roleSlug = session?.user.role ?? 'guest';
  const assignedArchitect = session?.permissions?.architect_model_id ?? cfg.architectModel;
  const assignedFallback = session?.permissions?.fallback_model_id ?? cfg.fallbackModel;
  const rowCls = `flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11px] ${
    isLight ? 'border-slate-900/10 bg-white text-[#0F172A]' : 'border-white/10 bg-[#0D0F14] text-zinc-200'
  }`;

  return (
    <div
      className={`space-y-3 rounded-lg border p-3.5 ${
        isLight ? 'border-slate-900/[0.09] bg-slate-50' : 'border-white/[0.08] bg-[#171A22]'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <SlidersHorizontal
            size={13}
            strokeWidth={1.5}
            className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
          />
          <span>Role-Assigned Cloud Models</span>
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
            isLight
              ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
              : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
          }`}
        >
          Backend RBAC Governed
        </span>
      </div>

      <div
        className={`rounded-md border p-2.5 text-[11px] leading-relaxed ${
          isLight
            ? 'border-emerald-600/25 bg-emerald-50 text-[#065F46]'
            : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
        }`}
      >
        <div className="flex items-center gap-1.5 font-medium">
          <Cpu size={12} strokeWidth={1.5} className="shrink-0" />
          <span>Chrome Built-in Gemini Nano 3B · Always $0.00 / 0.00 cr on-device</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className={rowCls}>
          <span className={isLight ? 'text-[#475569]' : 'text-zinc-400'}>Workspace Role</span>
          <span className="font-mono font-semibold">{roleSlug}</span>
        </div>
        <div className={rowCls}>
          <span className={isLight ? 'text-[#475569]' : 'text-zinc-400'}>Primary Cloud Architect</span>
          <span
            data-testid="assigned-architect-model"
            className={`font-mono font-semibold ${isLight ? 'text-[#D97706]' : 'text-amber-300'}`}
          >
            {assignedArchitect}
          </span>
        </div>
        <div className={rowCls}>
          <span className={isLight ? 'text-[#475569]' : 'text-zinc-400'}>Hybrid Safety Net</span>
          <span
            data-testid="assigned-fallback-model"
            className={`font-mono font-semibold ${isLight ? 'text-sky-700' : 'text-sky-300'}`}
          >
            {assignedFallback}
          </span>
        </div>
      </div>

      {canUseCarbonModels && (
        <div
          data-testid="carbon-tier-unlocked"
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
            isLight
              ? 'border-amber-600/30 bg-amber-50 text-[#92400E]'
              : 'border-amber-500/30 bg-amber-500/12 text-amber-200'
          }`}
        >
          <Sparkles size={12} strokeWidth={1.5} className="shrink-0 text-amber-400" />
          <span>Carbon VIP Tier Authorized by Server Role</span>
        </div>
      )}

      <p className={`flex items-start gap-1.5 text-[11px] leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
        <Shield size={12} strokeWidth={1.5} className="mt-0.5 shrink-0 text-sky-400" />
        <span>
          Cloud AI models are strictly assigned per role on the backend and executed via asynchronous
          jobs (<code>/api/v1/ai/jobs</code>) with zero browser API keys or pending socket timeouts.
        </span>
      </p>
    </div>
  );
};
