import React, { useState } from 'react';
import { ArrowUpRight, Loader2, MessageSquare, PanelRightOpen } from 'lucide-react';
import type { OsThemeMode } from '../../config/env';
import type { UiDictionary } from '../../i18n/en';

export interface GadgetStudioChatDockProps {
  version: number;
  isRefining: boolean;
  theme: OsThemeMode;
  dict: UiDictionary;
  onExpandSidebar: () => void;
  onSubmitPrompt: (prompt: string) => Promise<void>;
}

export const GadgetStudioChatDock: React.FC<GadgetStudioChatDockProps> = ({
  version,
  isRefining,
  theme,
  dict,
  onExpandSidebar,
  onSubmitPrompt,
}) => {
  const isLight = theme === 'light';
  const [dockPrompt, setDockPrompt] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dockPrompt.trim() || isRefining) return;
    await onSubmitPrompt(dockPrompt.trim());
    setDockPrompt('');
  };

  return (
    <form
      data-testid="studio-floating-chat-dock"
      onSubmit={(e) => void handleSubmit(e)}
      className={`fixed bottom-4 left-1/2 z-40 flex w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 items-center gap-2 rounded-2xl border p-2 shadow-2xl backdrop-blur-2xl ${
        isLight ? 'border-slate-900/15 bg-white/95 text-[#0F172A]' : 'border-white/12 bg-[#12141A]/95 text-zinc-100'
      }`}
    >
      <button
        type="button"
        data-testid="studio-expand-chat-sidebar-btn"
        onClick={onExpandSidebar}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium ${
          isLight ? 'border-slate-900/12 bg-slate-100 text-[#0F172A]' : 'border-white/10 bg-[#171A22] text-emerald-300'
        }`}
      >
        <MessageSquare size={13} strokeWidth={1.6} />
        <span>v{version}</span>
        <PanelRightOpen size={12} strokeWidth={1.5} />
      </button>
      <input
        type="text"
        value={dockPrompt}
        onChange={(e) => setDockPrompt(e.target.value)}
        disabled={isRefining}
        placeholder="Ask Cloud Architect to evolve the next version..."
        aria-label="Floating Copilot Dock Prompt"
        className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-xs focus:outline-none"
      />
      <button
        type="submit"
        disabled={isRefining || !dockPrompt.trim()}
        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/18 px-3 py-1.5 text-xs font-medium text-amber-200 disabled:opacity-50"
      >
        {isRefining ? <Loader2 size={13} strokeWidth={1.5} className="animate-spin" /> : <ArrowUpRight size={13} strokeWidth={1.5} />}
        <span>{dict.brainDrawer.refineSubmit}</span>
      </button>
    </form>
  );
};
