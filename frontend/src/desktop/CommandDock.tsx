import React, { useEffect, useRef, useState } from 'react';
import { Code2, Globe, Layers, Link2, Loader2, Play, Plus, Store, Terminal } from 'lucide-react';
import type { GlobalCodeModeResult } from '../ai/hybridEngine';
import type { DesktopGadgetRecord, QuotaStatus } from '../api/backendClient';
import type { OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import { DockOverlays } from './dock/DockOverlays';
import { GadgetIcon } from './GadgetIcon';
import { resolveGadgetOwnershipMeta, resolveGadgetVisibilityMeta } from './gadgetOwnershipMeta';

export type DockMode = 'create' | 'code_mode';
export type CompilePhase = 'idle' | 'architecting' | 'mounted';

export interface CommandDockProps {
  gadgets: DesktopGadgetRecord[];
  currentUserId?: string | null;
  focusedGadgetId: string | null;
  theme: OsThemeMode;
  quota?: QuotaStatus;
  dict: UiDictionary;
  initialPrompt?: string;
  onConsumeInitialPrompt?: () => void;
  onSelectGadget: (id: string) => void;
  onOpenStore?: () => void;
  onCompileNewGadget: (prompt: string) => Promise<void>;
  onRunCodeMode: (command: string) => Promise<GlobalCodeModeResult>;
}

export const CommandDock: React.FC<CommandDockProps> = ({
  gadgets,
  currentUserId,
  focusedGadgetId,
  theme,
  quota,
  dict,
  initialPrompt,
  onConsumeInitialPrompt,
  onSelectGadget,
  onOpenStore,
  onCompileNewGadget,
  onRunCodeMode,
}) => {
  const isLight = theme === 'light';
  const [mode, setMode] = useState<DockMode>('create');
  const [prompt, setPrompt] = useState(() => initialPrompt ?? '');
  const [compilePhase, setCompilePhase] = useState<CompilePhase>('idle');
  const [codeRunning, setCodeRunning] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<GlobalCodeModeResult | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!initialPrompt) return;
    setMode('create');
    setPrompt(initialPrompt);
    inputRef.current?.focus();
    onConsumeInitialPrompt?.();
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    const handleKeyDown = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;

    setErrorText(null);

    if (mode === 'create') {
      if (compilePhase !== 'idle') return;
      setCompilePhase('architecting');
      try {
        await onCompileNewGadget(trimmed);
        setPrompt('');
        setCompilePhase('mounted');
        setTimeout(() => setCompilePhase('idle'), 2400);
      } catch (err) {
        setCompilePhase('idle');
        setErrorText(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    if (codeRunning) return;
    setCodeRunning(true);
    try {
      const res = await onRunCodeMode(trimmed);
      setReceipt(res);
      setPrompt('');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setCodeRunning(false);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex flex-col items-center px-3">
      <DockOverlays
        compilePhase={compilePhase}
        receipt={receipt}
        errorText={errorText}
        isLight={isLight}
        onDismissReceipt={() => setReceipt(null)}
        onDismissError={() => setErrorText(null)}
      />

      <div
        className={`pointer-events-auto flex w-full max-w-3xl flex-col gap-2 rounded-2xl border p-2 backdrop-blur-2xl ${
          isLight
            ? 'border-slate-900/[0.11] bg-white/92 shadow-[0_18px_44px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)]'
            : 'border-white/[0.1] bg-[#12141A]/90 shadow-[0_20px_50px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.09)]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-center gap-1">
            {onOpenStore && (
              <button
                type="button"
                data-testid="dock-store-btn"
                onClick={onOpenStore}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11.5px] font-medium transition ${
                  isLight
                    ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46] hover:bg-emerald-100'
                    : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                }`}
              >
                <Store size={13} strokeWidth={1.5} />
                <span>Gadget Store</span>
              </button>
            )}

            {gadgets.map((g) => {
              const isActive = g.windowState.isOpen && !g.windowState.isMinimized;
              const isFocused = focusedGadgetId === g.id && isActive;
              const ownership = resolveGadgetOwnershipMeta(g, currentUserId);
              const vis = resolveGadgetVisibilityMeta(g);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGadget(g.id)}
                  title={`${g.title} · ${ownership.label} · ${vis.label} (v${g.version})`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11.5px] transition ${
                    isFocused
                      ? isLight
                        ? 'border-slate-900/18 bg-slate-900/[0.07] text-[#0F172A]'
                        : 'border-white/20 bg-white/[0.09] text-zinc-100'
                      : isActive
                        ? isLight
                          ? 'border-slate-900/10 bg-slate-900/[0.03] text-[#0F172A] hover:bg-slate-900/[0.07]'
                          : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]'
                        : isLight
                          ? 'border-transparent bg-transparent text-[#475569] hover:bg-slate-900/[0.04] hover:text-[#0F172A]'
                          : 'border-transparent bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                  }`}
                >
                  <GadgetIcon name={g.iconName} size={13} strokeWidth={1.5} />
                  <span className="max-w-[106px] truncate">{g.title}</span>
                  {vis.kind === 'public_store' && (
                    <Globe size={11} strokeWidth={1.6} className={isLight ? 'text-sky-600' : 'text-sky-400'} />
                  )}
                  {vis.kind === 'unlisted' && (
                    <Link2 size={11} strokeWidth={1.6} className={isLight ? 'text-amber-600' : 'text-amber-400'} />
                  )}
                  {g.windowState.isOpen && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        g.windowState.isMinimized
                          ? isLight
                            ? 'bg-[#D97706]'
                            : 'bg-amber-400'
                          : isLight
                            ? 'bg-[#059669]'
                            : 'bg-emerald-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div
            className={`flex items-center rounded-lg border p-0.5 text-[11px] ${
              isLight
                ? 'border-slate-900/[0.09] bg-slate-100'
                : 'border-white/[0.08] bg-[#090A0D]'
            }`}
          >
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                mode === 'create'
                  ? isLight ? 'bg-white text-[#0F172A] shadow-xs' : 'bg-[#1D212B] text-zinc-100 shadow-sm'
                  : isLight ? 'text-[#475569] hover:text-[#0F172A]' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Plus size={11} strokeWidth={1.5} />
              <span>Create Gadget</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('code_mode')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                mode === 'code_mode'
                  ? isLight ? 'bg-white text-[#0F172A] shadow-xs' : 'bg-[#1D212B] text-zinc-100 shadow-sm'
                  : isLight ? 'text-[#475569] hover:text-[#0F172A]' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Code2 size={11} strokeWidth={1.5} />
              <span>OS Command (Code Mode)</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-3 top-2.5 text-slate-400">
              {mode === 'create' ? <Layers size={14} strokeWidth={1.5} /> : <Terminal size={14} strokeWidth={1.5} />}
            </span>
            <input
              ref={inputRef}
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={mode === 'create' ? dict.commandDock.createPlaceholder : dict.commandDock.spotlightPlaceholder}
              aria-label={mode === 'create' ? 'Create New Gadget Prompt' : 'Global OS Command Input'}
              className={`w-full rounded-lg border py-2 pl-9 pr-14 text-xs focus:outline-none ${
                isLight
                  ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50 focus:bg-white'
                  : 'border-white/[0.09] bg-[#090A0D] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/45'
              }`}
            />
            <kbd
              className={`pointer-events-none absolute right-2.5 top-2 hidden rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline ${
                isLight ? 'border-slate-900/12 bg-white text-[#475569]' : 'border-white/10 bg-[#151821] text-zinc-400'
              }`}
            >
              Ctrl+K
            </kbd>
          </div>

          <button
            type="submit"
            disabled={!prompt.trim() || compilePhase === 'architecting' || codeRunning}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              mode === 'create'
                ? isLight
                  ? 'border-emerald-600/40 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
                  : 'border-emerald-500/45 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
                : isLight
                  ? 'border-sky-600/40 bg-sky-500/12 text-sky-800 hover:bg-sky-500/20'
                  : 'border-sky-400/45 bg-sky-400/15 text-sky-100 hover:bg-sky-400/25'
            }`}
          >
            {compilePhase === 'architecting' || codeRunning ? (
              <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <Play size={12} strokeWidth={1.5} />
            )}
            <span>
              {mode === 'create'
                ? dict.commandDock.buildButton
                : dict.commandDock.runCodeModeButton}
            </span>
          </button>
        </form>

        {quota && (
          <div
            className={`flex items-center justify-between px-1.5 text-[10.5px] ${
              isLight ? 'text-[#475569]' : 'text-zinc-500'
            }`}
          >
            <span>
              Cloud Architect builds UI once; Local Gemini Nano executes runtime tasks for $0.00
            </span>
            <span className="font-mono">
              {!quota.canCompile
                ? 'Sign in (+50 Starter Credits) to compile'
                : dict.commandDock.quotaRemaining(quota.compilesRemaining, quota.dailyCompileLimit)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
