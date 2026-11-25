import React from 'react';
import { Cpu, Layers, Lock, Terminal } from 'lucide-react';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import type { FrontendEnv, OsThemeMode } from '../../config/env';

export interface ArchitectureColumnsProps {
  gadget: GadgetSpec;
  cfg: FrontendEnv;
  theme?: OsThemeMode;
}

export const ArchitectureColumns: React.FC<ArchitectureColumnsProps> = ({
  gadget,
  cfg,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';

  return (
    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
      {/* Column 1: Deterministic JS Built Once */}
      <div
        className={`flex flex-col justify-between rounded-lg border p-3 ${
          isLight
            ? 'border-slate-900/[0.09] bg-white shadow-xs'
            : 'border-white/[0.08] bg-[#12141A] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
        }`}
      >
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-1.5">
            <span
              className={`flex items-center gap-1.5 font-medium ${
                isLight ? 'text-[#0F172A]' : 'text-zinc-100'
              }`}
            >
              <Terminal
                size={13}
                strokeWidth={1.5}
                className={isLight ? 'text-[#475569]' : 'text-zinc-400'}
              />
              <span>Deterministic JS Built Once</span>
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                isLight
                  ? 'border-slate-900/10 bg-slate-100 text-[#475569]'
                  : 'border-white/10 bg-white/[0.04] text-zinc-400'
              }`}
            >
              0 Tokens
            </span>
          </div>
          <p
            className={`text-[11.5px] leading-relaxed ${
              isLight ? 'text-[#475569]' : 'text-zinc-300'
            }`}
          >
            {gadget.architectSummary.deterministicJs}
          </p>
        </div>

        {gadget.declaredTools.length > 0 && (
          <div
            className={`mt-2.5 border-t pt-2 ${
              isLight ? 'border-slate-900/[0.07]' : 'border-white/[0.06]'
            }`}
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Exposed OS Tools
            </span>
            <div className="mt-1 flex flex-wrap gap-1">
              {gadget.declaredTools.map((tool) => (
                <span
                  key={tool.name}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
                    isLight
                      ? 'border-slate-900/10 bg-slate-50 text-[#0F172A]'
                      : 'border-white/10 bg-[#171A22] text-zinc-300'
                  }`}
                >
                  {tool.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Column 2: Taught to 3B Local Nano */}
      <div
        className={`flex flex-col justify-between rounded-lg border p-3 ${
          isLight
            ? 'border-emerald-600/30 bg-white shadow-xs'
            : 'border-emerald-500/25 bg-[#12141A] shadow-[inset_0_1px_0_rgba(16,185,129,0.12)]'
        }`}
      >
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-1.5">
            <span
              className={`flex items-center gap-1.5 font-medium ${
                isLight ? 'text-[#059669]' : 'text-emerald-200'
              }`}
            >
              <Cpu
                size={13}
                strokeWidth={1.5}
                className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
              />
              <span>Taught to 3B Local Nano</span>
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                  : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              $0.00 Local
            </span>
          </div>
          <p
            className={`mb-2 text-[11.5px] leading-relaxed ${
              isLight ? 'text-[#475569]' : 'text-zinc-300'
            }`}
          >
            {gadget.architectSummary.taughtToNano}
          </p>

          {gadget.nanoTasks.map((task) => (
            <div
              key={task.id}
              className={`mt-1.5 rounded border p-2 ${
                isLight ? 'border-slate-900/[0.08] bg-slate-50' : 'border-white/[0.06] bg-[#090A0D]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-mono text-[10.5px]">
                <span className={isLight ? 'text-[#059669]' : 'text-emerald-300'}>{task.id}</span>
                <span className="text-slate-500">{task.modality}</span>
              </div>
              <p
                className={`mt-1 line-clamp-2 text-[11px] ${
                  isLight ? 'text-[#475569]' : 'text-zinc-400'
                }`}
              >
                {task.instruction}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <Lock
                  size={10}
                  strokeWidth={1.5}
                  className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
                />
                {task.fields.map((field) => (
                  <span
                    key={field.name}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      isLight
                        ? 'bg-emerald-600/10 text-[#047857]'
                        : 'bg-emerald-500/10 text-emerald-200'
                    }`}
                  >
                    {field.name}:{field.type}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Column 3: Reserved for Cloud Master (>3B) */}
      <div
        className={`flex flex-col justify-between rounded-lg border p-3 ${
          isLight
            ? 'border-amber-600/30 bg-white shadow-xs'
            : 'border-amber-500/25 bg-[#12141A] shadow-[inset_0_1px_0_rgba(245,158,11,0.1)]'
        }`}
      >
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-1.5">
            <span
              className={`flex items-center gap-1.5 font-medium ${
                isLight ? 'text-[#D97706]' : 'text-amber-200'
              }`}
            >
              <Layers
                size={13}
                strokeWidth={1.5}
                className={isLight ? 'text-[#D97706]' : 'text-amber-400'}
              />
              <span>Reserved for Cloud Master (&gt;3B)</span>
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                isLight
                  ? 'border-amber-600/30 bg-amber-500/12 text-[#B45309]'
                  : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
              }`}
            >
              {cfg.architectModel}
            </span>
          </div>
          <p
            className={`text-[11.5px] leading-relaxed ${
              isLight ? 'text-[#475569]' : 'text-zinc-300'
            }`}
          >
            {gadget.architectSummary.reservedForMaster}
          </p>

          {gadget.masterTasks.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {gadget.masterTasks.map((mt) => (
                <div
                  key={mt.id}
                  className={`rounded border p-2 ${
                    isLight
                      ? 'border-slate-900/[0.08] bg-slate-50'
                      : 'border-white/[0.06] bg-[#090A0D]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10.5px]">
                    <span className={isLight ? 'text-[#D97706]' : 'text-amber-300'}>{mt.id}</span>
                    <span className="text-slate-500">ONLY_IN_CLOUD</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {mt.fields.map((f) => (
                      <span
                        key={f.name}
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          isLight
                            ? 'bg-amber-500/12 text-[#92400E]'
                            : 'bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        {f.name}:{f.type}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
