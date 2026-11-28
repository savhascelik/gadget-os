import React, { useState } from 'react';
import { ArrowRight, Cpu, Terminal } from 'lucide-react';

export interface StoreStudioLauncherProps {
  isLight: boolean;
  onLaunchStudio: (draftPrompt?: string) => void;
}

const STARTER_BLUEPRINTS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Screen region reader + tone filter',
    prompt:
      'Capture a screen region in a background Worker, extract new chat lines with visual Local Nano, deduplicate in JS, and classify tone with a second Nano specialist.',
  },
  {
    label: 'Chunked contract clause risk table',
    prompt:
      'Split long agreements into clause chunks in JS, score risk and obligations sequentially on Local Nano ($0.00) with a live progress bar, and export flagged items to CSV.',
  },
  {
    label: 'Camera frame checklist observer',
    prompt:
      'Observe webcam frames when scene pixels change, verify safety or desk checklist items with multimodal Local Nano, and log timestamped checks locally.',
  },
];

export const StoreStudioLauncher: React.FC<StoreStudioLauncherProps> = ({
  isLight,
  onLaunchStudio,
}) => {
  const [draft, setDraft] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    onLaunchStudio(trimmed || undefined);
  };

  return (
    <section
      aria-label="Build Custom Gadget in Studio"
      data-testid="store-studio-launcher"
      className={`rounded-[22px] border p-5 sm:p-7 ${
        isLight
          ? 'border-slate-900/[0.09] bg-slate-50/90 text-[#0F172A]'
          : 'border-white/[0.08] bg-[#10141C] text-zinc-100'
      }`}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] tracking-wide">
            <Cpu size={12} strokeWidth={1.6} className={isLight ? 'text-[#059669]' : 'text-emerald-400'} />
            <span className={isLight ? 'font-semibold text-[#065F46]' : 'font-semibold text-emerald-300'}>
              BUILD STUDIO · COMPILE ONCE, RUN LOCALLY ($0.00)
            </span>
          </div>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
            Need a specific tool? Compile your own for local Gemini Nano.
          </h2>
          <p className={`text-xs leading-relaxed sm:text-[13px] ${isLight ? 'text-slate-600' : 'text-zinc-400'}`}>
            Describe the workflow once. Cloud Gemini writes the interface, Worker logic, and JSON schemas;
            your browser runs daily tasks on-device for $0.00.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onLaunchStudio(draft.trim() || undefined)}
          className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition lg:inline-flex ${
            isLight
              ? 'border-slate-900/15 bg-white text-[#0F172A] hover:bg-slate-100'
              : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
          }`}
        >
          <span>Open Empty Studio</span>
          <ArrowRight size={13} strokeWidth={1.6} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Terminal
            size={14}
            strokeWidth={1.6}
            className={`pointer-events-none absolute left-3.5 top-3 ${
              isLight ? 'text-slate-400' : 'text-zinc-400'
            }`}
          />
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            data-testid="store-studio-prompt-input"
            aria-label="Describe a custom Gadget to build in Studio"
            placeholder="Describe what your tool should read, filter, or automate..."
            className={`w-full rounded-xl border py-2.5 pl-9 pr-3.5 text-xs transition focus:outline-none sm:text-[13px] ${
              isLight
                ? 'border-slate-900/15 bg-white text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50'
                : 'border-white/10 bg-[#0B0D12] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/45'
            }`}
          />
        </div>

        <button
          type="submit"
          data-testid="store-studio-launch-btn"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-semibold text-[#04130D] transition hover:bg-emerald-400"
        >
          <span>{draft.trim() ? 'Continue in Studio' : 'Open Build Studio'}</span>
          <ArrowRight size={13} strokeWidth={1.7} />
        </button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className={`mr-1 font-mono text-[10.5px] ${isLight ? 'text-slate-500' : 'text-zinc-500'}`}>
          Examples:
        </span>
        {STARTER_BLUEPRINTS.map((bp) => (
          <button
            key={bp.label}
            type="button"
            onClick={() => setDraft(bp.prompt)}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
              isLight
                ? 'border-slate-900/12 bg-white text-slate-700 hover:border-emerald-600/40 hover:text-[#065F46]'
                : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-emerald-500/35 hover:text-emerald-200'
            }`}
          >
            {bp.label}
          </button>
        ))}
      </div>
    </section>
  );
};
