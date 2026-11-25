import React, { useEffect, useState } from 'react';
import { Search, Wrench } from 'lucide-react';
import type { RegisteredToolEntry, ToolRegistry } from '../../runtime';

export interface OsToolsPopoverProps {
  toolRegistry: ToolRegistry;
  isLight: boolean;
}

export const OsToolsPopover: React.FC<OsToolsPopoverProps> = ({ toolRegistry, isLight }) => {
  const [open, setOpen] = useState(false);
  const [toolQuery, setToolQuery] = useState('');
  const [allTools, setAllTools] = useState<RegisteredToolEntry[]>(() => toolRegistry.listTools());

  useEffect(() => {
    setAllTools(toolRegistry.listTools());
    return toolRegistry.subscribe(() => {
      setAllTools(toolRegistry.listTools());
    });
  }, [toolRegistry]);

  const displayedTools = toolQuery.trim()
    ? toolRegistry.searchTools(toolQuery.trim(), 12)
    : allTools.map((t) => ({ ...t, score: 1 }));

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11.5px] font-medium transition ${
          open
            ? isLight
              ? 'border-emerald-600/40 bg-emerald-600/12 text-[#059669]'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
            : isLight
              ? 'border-slate-900/12 bg-slate-900/[0.03] text-[#475569] hover:bg-slate-900/[0.07] hover:text-[#0F172A]'
              : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08] hover:text-zinc-100'
        }`}
      >
        <Wrench size={12} strokeWidth={1.5} />
        <span className="hidden lg:inline">OS Tools ({allTools.length})</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Central OS Tool Registry"
          className={`absolute right-0 top-8 z-50 w-96 rounded-xl border p-3 shadow-2xl backdrop-blur-2xl ${
            isLight
              ? 'border-slate-900/[0.12] bg-white/98 text-[#0F172A]'
              : 'border-white/[0.12] bg-[#12141A]/98 text-zinc-100'
          }`}
        >
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold">Central OS Tool Registry</h3>
              <p className={`text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Progressive BM25 discovery for Global Code Mode
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`rounded border px-1.5 py-0.5 text-[10.5px] ${
                isLight
                  ? 'border-slate-900/12 text-[#475569] hover:text-[#0F172A]'
                  : 'border-white/10 text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Close
            </button>
          </div>

          <div className="relative mb-2.5">
            <Search
              size={12}
              strokeWidth={1.5}
              className="pointer-events-none absolute left-2.5 top-2 text-slate-400"
            />
            <input
              type="text"
              value={toolQuery}
              onChange={(e) => setToolQuery(e.target.value)}
              placeholder="Test progressive searchTools(query)..."
              className={`w-full rounded-md border py-1.5 pl-7 pr-2.5 text-xs focus:outline-none ${
                isLight
                  ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/45'
                  : 'border-white/10 bg-[#090A0D] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/45'
              }`}
            />
          </div>

          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {displayedTools.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No matching tools registered.
              </p>
            ) : (
              displayedTools.map((t) => (
                <div
                  key={t.name}
                  className={`rounded-lg border p-2 ${
                    isLight
                      ? 'border-slate-900/[0.08] bg-slate-50'
                      : 'border-white/[0.07] bg-[#171A22]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[11.5px] font-medium ${
                        isLight ? 'text-[#059669]' : 'text-emerald-300'
                      }`}
                    >
                      {t.name}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                        isLight
                          ? 'border-slate-900/10 bg-white text-[#475569]'
                          : 'border-white/10 bg-white/[0.04] text-zinc-400'
                      }`}
                    >
                      {t.source}
                    </span>
                  </div>
                  <p className={`mt-0.5 text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-300'}`}>
                    {t.description}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
