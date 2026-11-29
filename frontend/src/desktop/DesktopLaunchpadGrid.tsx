import React from 'react';
import { Download, Globe, Link2, Lock, Sparkles, Store, User } from 'lucide-react';
import { resolveMediaPreviewUrl, type DesktopGadgetRecord } from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import { GadgetIcon } from './GadgetIcon';
import {
  resolveGadgetOwnershipMeta,
  resolveGadgetVisibilityMeta,
} from './gadgetOwnershipMeta';

export interface DesktopLaunchpadGridProps {
  gadgets: DesktopGadgetRecord[];
  currentUserId?: string | null;
  theme: OsThemeMode;
  cfg: FrontendEnv;
  dict: UiDictionary;
  onOpenGadget: (id: string) => void;
  onOpenStore?: () => void;
}

export const DesktopLaunchpadGrid: React.FC<DesktopLaunchpadGridProps> = ({
  gadgets,
  currentUserId,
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
        className="grid w-fit grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-1"
      >
        {gadgets.map((g) => {
          const isOpen = g.windowState.isOpen && !g.windowState.isMinimized;
          const ownership = resolveGadgetOwnershipMeta(g, currentUserId);
          const vis = resolveGadgetVisibilityMeta(g);
          const hasCustomIcon =
            Boolean(g.iconUrl) &&
            (g.iconUrl!.includes('/media/') || g.iconUrl!.startsWith('data:'));

          const ownerCls =
            ownership.kind === 'mine'
              ? isLight
                ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                : 'border-emerald-500/30 bg-emerald-500/14 text-emerald-300'
              : ownership.kind === 'forked'
                ? isLight
                  ? 'border-sky-600/25 bg-sky-50 text-sky-800'
                  : 'border-sky-400/25 bg-sky-400/12 text-sky-200'
                : isLight
                  ? 'border-slate-900/10 bg-slate-100 text-slate-600'
                  : 'border-white/10 bg-white/[0.04] text-zinc-400';

          const visCls =
            vis.kind === 'public_store'
              ? isLight
                ? 'border-sky-600/35 bg-sky-500/12 text-sky-800'
                : 'border-sky-400/35 bg-sky-400/15 text-sky-200'
              : vis.kind === 'unlisted'
                ? isLight
                  ? 'border-amber-600/35 bg-amber-50 text-[#92400E]'
                  : 'border-amber-500/35 bg-amber-500/14 text-amber-200'
                : isLight
                  ? 'border-slate-900/10 bg-slate-50 text-slate-500'
                  : 'border-white/[0.07] bg-white/[0.03] text-zinc-400';

          return (
            <button
              key={g.id}
              type="button"
              data-testid={`desktop-icon-${g.slug}`}
              data-ownership={ownership.kind}
              data-visibility={vis.kind}
              title={`${g.title} · ${ownership.label} · ${vis.label} (v${g.version})`}
              onClick={() => onOpenGadget(g.id)}
              className={`group flex w-48 items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                isLight
                  ? isOpen
                    ? 'border-slate-900/[0.16] bg-white/95 shadow-sm'
                    : 'border-slate-900/[0.08] bg-white/75 hover:border-slate-900/[0.15] hover:bg-white'
                  : isOpen
                    ? 'border-white/[0.15] bg-[#12141A]/92 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'border-white/[0.07] bg-[#12141A]/60 hover:border-white/[0.15] hover:bg-[#12141A]/88'
              }`}
            >
              <span
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border transition ${
                  isLight
                    ? 'border-slate-900/10 bg-slate-50 text-[#0F172A] group-hover:border-emerald-600/35 group-hover:text-[#059669]'
                    : 'border-white/10 bg-[#171A22] text-zinc-200 group-hover:border-emerald-500/35 group-hover:text-emerald-300'
                }`}
              >
                {hasCustomIcon ? (
                  <img src={resolveMediaPreviewUrl(g.iconUrl!)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <GadgetIcon name={g.iconName} size={17} strokeWidth={1.5} />
                )}
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-1">
                  <span
                    className={`block truncate text-xs font-medium tracking-tight ${
                      isLight ? 'text-[#0F172A]' : 'text-zinc-100'
                    }`}
                  >
                    {g.title}
                  </span>
                  <span className={`shrink-0 font-mono text-[9.5px] ${isLight ? 'text-slate-400' : 'text-zinc-500'}`}>
                    v{g.version}
                  </span>
                </span>

                <span className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[9.5px]">
                  <span className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.2 font-medium ${ownerCls}`}>
                    {ownership.kind === 'mine' ? (
                      <User size={9} strokeWidth={1.7} />
                    ) : ownership.kind === 'forked' ? (
                      <Download size={9} strokeWidth={1.7} />
                    ) : (
                      <Sparkles size={9} strokeWidth={1.7} />
                    )}
                    <span>{ownership.shortLabel}</span>
                  </span>

                  {ownership.kind !== 'starter' && (
                    <span className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.2 font-medium ${visCls}`}>
                      {vis.kind === 'public_store' ? (
                        <Globe size={9} strokeWidth={1.7} />
                      ) : vis.kind === 'unlisted' ? (
                        <Link2 size={9} strokeWidth={1.7} />
                      ) : (
                        <Lock size={9} strokeWidth={1.7} />
                      )}
                      <span>{vis.shortLabel}</span>
                    </span>
                  )}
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
            className={`group flex w-48 items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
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
