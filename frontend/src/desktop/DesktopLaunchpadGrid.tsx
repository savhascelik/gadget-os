import React from 'react';
import { Store } from 'lucide-react';
import type { DesktopGadgetRecord } from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import { GadgetIcon } from './GadgetIcon';

export interface DesktopLaunchpadGridProps {
  gadgets: DesktopGadgetRecord[];
  theme: OsThemeMode;
  cfg: FrontendEnv;
  dict: UiDictionary;
  onOpenGadget: (id: string) => void;
  onOpenStore?: () => void;
}

export const DesktopLaunchpadGrid: React.FC<DesktopLaunchpadGridProps> = ({
  gadgets,
  theme,
  cfg,
  dict,
  onOpenGadget,
  onOpenStore,
}) => {
  const isLight = theme === 'light';

  return (
    <>
      <section
        aria-label="Installed Gadgets Launchpad"
        className="grid w-fit grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-1"
      >
        {gadgets.map((g) => {
          const isOpen = g.windowState.isOpen && !g.windowState.isMinimized;
          return (
            <button
              key={g.id}
              type="button"
              data-testid={`desktop-icon-${g.slug}`}
              onClick={() => onOpenGadget(g.id)}
              className={`group flex w-44 items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                isLight
                  ? isOpen
                    ? 'border-slate-900/[0.15] bg-white/95 shadow-sm'
                    : 'border-slate-900/[0.08] bg-white/75 hover:border-slate-900/[0.15] hover:bg-white'
                  : isOpen
                    ? 'border-white/[0.14] bg-[#12141A]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'border-white/[0.06] bg-[#12141A]/55 hover:border-white/[0.14] hover:bg-[#12141A]/85'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition ${
                  isLight
                    ? 'border-slate-900/10 bg-slate-50 text-[#0F172A] group-hover:border-emerald-600/35 group-hover:text-[#059669]'
                    : 'border-white/10 bg-[#171A22] text-zinc-200 group-hover:border-emerald-500/35 group-hover:text-emerald-300'
                }`}
              >
                <GadgetIcon name={g.iconName} size={18} strokeWidth={1.5} />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-xs font-medium tracking-tight ${
                    isLight ? 'text-[#0F172A]' : 'text-zinc-100'
                  }`}
                >
                  {g.title}
                </span>
                <span
                  className={`mt-0.5 flex items-center gap-1.5 font-mono text-[10px] ${
                    isLight ? 'text-[#059669]' : 'text-emerald-400/90'
                  }`}
                >
                  <span>$0.00 Local</span>
                  <span className={isLight ? 'text-slate-300' : 'text-zinc-600'}>·</span>
                  <span className={isLight ? 'text-[#475569]' : 'text-zinc-400'}>v{g.version}</span>
                </span>
              </span>
            </button>
          );
        })}

        {onOpenStore && (
          <button
            type="button"
            data-testid="desktop-open-store-btn"
            onClick={onOpenStore}
            className={`group flex w-44 items-center gap-3 rounded-xl border p-2.5 text-left transition ${
              isLight
                ? 'border-emerald-600/25 bg-emerald-50/75 hover:border-emerald-600/45 hover:bg-emerald-50'
                : 'border-emerald-500/25 bg-[#0D1314]/80 hover:border-emerald-500/45 hover:bg-[#111B1D]'
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                isLight
                  ? 'border-emerald-600/30 bg-white text-[#059669]'
                  : 'border-emerald-500/30 bg-[#171A22] text-emerald-300'
              }`}
            >
              <Store size={18} strokeWidth={1.5} />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={`block truncate text-xs font-medium tracking-tight ${
                  isLight ? 'text-[#0F172A]' : 'text-zinc-100'
                }`}
              >
                Gadget Store
              </span>
              <span className="mt-0.5 block font-mono text-[10px] text-emerald-400">
                Browse &amp; Publish
              </span>
            </span>
          </button>
        )}
      </section>

      <div className="pointer-events-none absolute right-6 top-5 hidden max-w-sm text-right lg:block">
        <p className={`text-xs font-medium tracking-tight ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
          {dict.brand.tagline}
        </p>
        <p className={`mt-0.5 font-mono text-[10.5px] ${isLight ? 'text-slate-400' : 'text-zinc-600'}`}>
          Sandboxed CSP connect-src &apos;none&apos; · BroadcastChannel Mesh · {cfg.architectModel}
        </p>
      </div>
    </>
  );
};
