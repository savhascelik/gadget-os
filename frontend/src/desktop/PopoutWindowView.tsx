import React, { useMemo, useState } from 'react';
import { ArrowLeft, Moon, Radio, Sliders, Sun } from 'lucide-react';
import { isDirectChromeNanoAvailable } from '../ai/hybridEngine';
import { readOfflineGadgets } from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import { findDefaultGadgetBySlugOrId } from '../gadgets';
import type { UiDictionary } from '../i18n/en';
import {
  GadgetSandboxHost,
  globalMeshBus,
  globalToolRegistry,
  type SandboxActivityState,
} from '../runtime';
import { GadgetIcon } from './GadgetIcon';
import { InspectBrainDrawer } from './InspectBrainDrawer';

export interface PopoutWindowViewProps {
  slugOrId: string;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  cfg: FrontendEnv;
  dict: UiDictionary;
  onReturnToDesktop: () => void;
}

export const PopoutWindowView: React.FC<PopoutWindowViewProps> = ({
  slugOrId,
  theme,
  onToggleTheme,
  cfg,
  dict,
  onReturnToDesktop,
}) => {
  const isLight = theme === 'light';
  const [brainOpen, setBrainOpen] = useState(false);
  const [activity, setActivity] = useState<SandboxActivityState>({ state: 'idle' });

  const resolvedSpec = useMemo(() => {
    const cached = readOfflineGadgets() ?? [];
    const matchCached = cached.find(
      (g) => g.slug === slugOrId || g.id === slugOrId
    );
    if (matchCached) return matchCached.spec;
    return findDefaultGadgetBySlugOrId(slugOrId) ?? null;
  }, [slugOrId]);

  if (!resolvedSpec) {
    return (
      <div
        data-theme={theme}
        className={`flex min-h-screen flex-col items-center justify-center gap-3 p-6 ${
          isLight ? 'bg-[#F4F5F8] text-[#0F172A]' : 'bg-[#090A0D] text-zinc-200'
        }`}
      >
        <h1 className="text-sm font-semibold">Gadget Window Not Found</h1>
        <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
          No installed Gadget matched &ldquo;{slugOrId}&rdquo;.
        </p>
        <button
          type="button"
          onClick={onReturnToDesktop}
          className={`rounded-md border px-3 py-1.5 text-xs ${
            isLight
              ? 'border-slate-900/15 bg-white hover:bg-slate-100'
              : 'border-white/15 bg-white/[0.06] hover:bg-white/10'
          }`}
        >
          Return to {dict.brand.name}
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="popout-window-view"
      data-theme={theme}
      className={`flex h-screen w-screen flex-col ${
        isLight ? 'bg-white text-[#0F172A]' : 'bg-[#12141A] text-zinc-100'
      }`}
    >
      <header
        className={`flex h-9 shrink-0 items-center justify-between border-b px-3 ${
          isLight
            ? 'border-slate-900/[0.09] bg-slate-50'
            : 'border-white/[0.08] bg-[#151821]'
        }`}
      >
        <div className="flex items-center gap-2">
          <GadgetIcon name={resolvedSpec.iconName} size={14} strokeWidth={1.5} />
          <span className="text-xs font-semibold tracking-tight">{resolvedSpec.title}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${
              isLight
                ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
            }`}
          >
            <Radio size={10} strokeWidth={1.5} />
            <span>OS Mesh Live (BroadcastChannel)</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${
              isLight
                ? 'border-slate-900/10 bg-white text-[#475569]'
                : 'border-white/10 bg-white/[0.04] text-zinc-300'
            }`}
          >
            {activity.state === 'completed'
              ? `${activity.source === 'on_device' ? 'gemini-nano' : activity.modelUsed ?? 'Cloud'} · ${activity.latencyMs}ms`
              : isDirectChromeNanoAvailable()
                ? dict.windowChrome.localBadge
                : dict.windowChrome.cloudFallbackBadge}
          </span>
          <button
            type="button"
            onClick={() => setBrainOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
              isLight
                ? 'border-slate-900/12 bg-white text-[#0F172A] hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/10'
            }`}
          >
            <Sliders size={11} strokeWidth={1.5} />
            <span>{dict.windowChrome.inspectBrain}</span>
          </button>
          <button
            type="button"
            data-testid="theme-toggle-btn"
            aria-label={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            title={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            onClick={onToggleTheme}
            className={`inline-flex h-6 w-6 items-center justify-center rounded border ${
              isLight
                ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-zinc-100'
            }`}
          >
            {isLight ? (
              <Moon size={11.5} strokeWidth={1.5} />
            ) : (
              <Sun size={11.5} strokeWidth={1.5} />
            )}
          </button>
          <button
            type="button"
            onClick={onReturnToDesktop}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
              isLight
                ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'
            }`}
          >
            <ArrowLeft size={11} strokeWidth={1.5} />
            <span>Workspace</span>
          </button>
        </div>
      </header>

      {brainOpen && (
        <InspectBrainDrawer
          gadget={resolvedSpec}
          cfg={cfg}
          dict={dict}
          theme={theme}
          onClose={() => setBrainOpen(false)}
        />
      )}

      <div className="min-h-0 flex-1">
        <GadgetSandboxHost
          gadget={resolvedSpec}
          theme={theme}
          meshBus={globalMeshBus}
          toolRegistry={globalToolRegistry}
          onActivityChange={setActivity}
        />
      </div>
    </div>
  );
};
