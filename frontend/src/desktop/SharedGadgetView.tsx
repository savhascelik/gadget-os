import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  GitFork,
  Layers,
  Loader2,
  Moon,
  Sliders,
  Sun,
} from 'lucide-react';
import {
  backendClient,
  type DesktopGadgetRecord,
  type SharedGadgetPayload,
} from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import { DEFAULT_GADGETS } from '../gadgets';
import type { UiDictionary } from '../i18n/en';
import {
  GadgetSandboxHost,
  globalMeshBus,
  globalToolRegistry,
  type SandboxActivityState,
} from '../runtime';
import { GadgetIcon } from './GadgetIcon';
import { InspectBrainDrawer } from './InspectBrainDrawer';

export interface SharedGadgetViewProps {
  slug: string;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  cfg: FrontendEnv;
  dict: UiDictionary;
  onForkedToDesktop: (forked: DesktopGadgetRecord) => void;
  onBackToDesktop: () => void;
}

export const SharedGadgetView: React.FC<SharedGadgetViewProps> = ({
  slug,
  theme,
  onToggleTheme,
  cfg,
  dict,
  onForkedToDesktop,
  onBackToDesktop,
}) => {
  const isLight = theme === 'light';
  const [payload, setPayload] = useState<SharedGadgetPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [forking, setForking] = useState(false);
  const [brainOpen, setBrainOpen] = useState(false);
  const [activity, setActivity] = useState<SandboxActivityState>({ state: 'idle' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    backendClient
      .getSharedGadget(slug, DEFAULT_GADGETS)
      .then((res) => {
        if (!active) return;
        setPayload(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const handleFork = async () => {
    setForking(true);
    setError(null);
    try {
      const forked = await backendClient.forkSharedGadget(slug, DEFAULT_GADGETS);
      onForkedToDesktop(forked);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setForking(false);
    }
  };

  return (
    <div
      data-testid="shared-gadget-view"
      data-theme={theme}
      className={`os-desktop-canvas flex min-h-screen flex-col ${
        isLight ? 'text-[#0F172A]' : 'text-zinc-100'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`flex h-11 items-center justify-between border-b px-4 backdrop-blur-xl ${
          isLight
            ? 'border-slate-900/[0.09] bg-white/90'
            : 'border-white/[0.08] bg-[#12141A]/90'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToDesktop}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
              isLight
                ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/10'
            }`}
          >
            <ArrowLeft size={13} strokeWidth={1.5} />
            <span>Open Full Desktop</span>
          </button>
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <Layers
              size={13}
              strokeWidth={1.5}
              className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
            />
            <span>{dict.brand.name}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-3 py-0.5 font-mono text-[11px] ${
              isLight
                ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            Runs $0.00 On Your Device
          </span>
          <button
            type="button"
            data-testid="theme-toggle-btn"
            aria-label={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            title={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            onClick={onToggleTheme}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
              isLight
                ? 'border-slate-900/12 bg-slate-50 text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-zinc-100'
            }`}
          >
            {isLight ? (
              <Moon size={13} strokeWidth={1.5} />
            ) : (
              <Sun size={13} strokeWidth={1.5} />
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-6">
        {loading ? (
          <div
            className={`flex flex-1 items-center justify-center gap-2 text-xs ${
              isLight ? 'text-[#475569]' : 'text-zinc-400'
            }`}
          >
            <Loader2
              size={15}
              strokeWidth={1.5}
              className={`animate-spin ${isLight ? 'text-[#059669]' : 'text-emerald-400'}`}
            />
            <span>Resolving shared Gadget specification...</span>
          </div>
        ) : !payload ? (
          <div
            className={`mx-auto mt-12 max-w-md rounded-xl border p-6 text-center ${
              isLight
                ? 'border-slate-900/[0.09] bg-white'
                : 'border-white/[0.08] bg-[#12141A]'
            }`}
          >
            <h1 className="text-sm font-semibold">Shared Gadget Not Found</h1>
            <p className={`mt-1 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              {error ?? `No published Gadget matched "${slug}".`}
            </p>
            <button
              type="button"
              onClick={onBackToDesktop}
              className={`mt-4 rounded-md border px-3 py-1.5 text-xs font-medium ${
                isLight
                  ? 'border-emerald-600/35 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
              }`}
            >
              Launch {dict.brand.name} Workspace
            </button>
          </div>
        ) : (
          <div
            className={`flex flex-1 flex-col overflow-hidden rounded-xl border shadow-2xl ${
              isLight
                ? 'border-slate-900/[0.11] bg-white'
                : 'border-white/[0.12] bg-[#12141A]'
            }`}
          >
            {/* Shared Landing Frame Header */}
            <div
              className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 ${
                isLight
                  ? 'border-slate-900/[0.08] bg-slate-50'
                  : 'border-white/[0.08] bg-[#151821]'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                    isLight
                      ? 'border-slate-900/10 bg-white text-[#059669]'
                      : 'border-white/10 bg-[#1D212B] text-emerald-300'
                  }`}
                >
                  <GadgetIcon name={payload.gadget.iconName} size={18} strokeWidth={1.5} />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-sm font-semibold tracking-tight">
                      {payload.gadget.title}
                    </h1>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
                        isLight
                          ? 'border-slate-900/10 bg-white text-[#475569]'
                          : 'border-white/10 bg-white/[0.04] text-zinc-400'
                      }`}
                    >
                      v{payload.gadget.version}
                    </span>
                  </div>
                  <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                    {payload.gadget.subtitle} · Published by {payload.author.displayName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {activity.state === 'completed' && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                      isLight
                        ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                        : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                    }`}
                  >
                    {activity.source === 'on_device' ? 'On-Device Nano' : 'Hybrid Cloud'} ·{' '}
                    {activity.latencyMs}ms
                  </span>
                )}
                <button
                  type="button"
                  aria-expanded={brainOpen}
                  onClick={() => setBrainOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    isLight
                      ? 'border-slate-900/12 bg-white text-[#0F172A] hover:bg-slate-100'
                      : 'border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <Sliders size={13} strokeWidth={1.5} />
                  <span>{dict.windowChrome.inspectBrain}</span>
                </button>
                <button
                  type="button"
                  disabled={forking}
                  onClick={handleFork}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                    isLight
                      ? 'border-emerald-600/40 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
                      : 'border-emerald-500/45 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
                  }`}
                >
                  {forking ? (
                    <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />
                  ) : (
                    <GitFork size={13} strokeWidth={1.5} />
                  )}
                  <span>{dict.windowChrome.forkToDesktop}</span>
                </button>
              </div>
            </div>

            {error && (
              <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-500">
                {error}
              </div>
            )}

            {brainOpen && (
              <InspectBrainDrawer
                gadget={payload.gadget.spec}
                cfg={cfg}
                dict={dict}
                theme={theme}
              />
            )}

            <div className="min-h-[520px] flex-1">
              <GadgetSandboxHost
                gadget={payload.gadget.spec}
                theme={theme}
                meshBus={globalMeshBus}
                toolRegistry={globalToolRegistry}
                onActivityChange={setActivity}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
