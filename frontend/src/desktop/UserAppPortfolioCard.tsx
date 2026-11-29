import React from 'react';
import {
  Download,
  ExternalLink,
  Globe,
  Layers,
  Link2,
  Lock,
  Share2,
  Sliders,
  Sparkles,
  Store,
  User,
} from 'lucide-react';
import { resolveMediaPreviewUrl, type DesktopGadgetRecord } from '../api/backendClient';
import type { OsThemeMode } from '../config/env';
import { formatStoreCategoryLabel } from '../store/storeCategories';
import { GadgetIcon } from './GadgetIcon';
import type { GadgetOwnershipBadgeMeta, GadgetVisibilityBadgeMeta } from './gadgetOwnershipMeta';

export interface UserAppPortfolioCardProps {
  record: DesktopGadgetRecord;
  ownership: GadgetOwnershipBadgeMeta;
  vis: GadgetVisibilityBadgeMeta;
  isStarter: boolean;
  theme: OsThemeMode;
  onOpenStudio: () => void;
  onOpenBrainIde?: () => void;
  onManageShare: () => void;
  onOpenStoreProduct: (storeSlug: string) => void;
  onOpenPwa: () => void;
}

export const UserAppPortfolioCard: React.FC<UserAppPortfolioCardProps> = ({
  record,
  ownership,
  vis,
  isStarter,
  theme,
  onOpenStudio,
  onOpenBrainIde,
  onManageShare,
  onOpenStoreProduct,
  onOpenPwa,
}) => {
  const isLight = theme === 'light';
  const hasCustomIcon =
    Boolean(record.iconUrl) &&
    (record.iconUrl!.includes('/media/') || record.iconUrl!.startsWith('data:'));

  const ownerCls =
    ownership.kind === 'mine'
      ? isLight
        ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
        : 'border-emerald-500/30 bg-emerald-500/14 text-emerald-300'
      : ownership.kind === 'forked'
        ? isLight
          ? 'border-sky-600/30 bg-sky-50 text-sky-800'
          : 'border-sky-400/30 bg-sky-400/12 text-sky-200'
        : isLight
          ? 'border-slate-900/10 bg-slate-100 text-slate-600'
          : 'border-white/10 bg-white/[0.04] text-zinc-400';

  const visCls =
    vis.kind === 'public_store'
      ? isLight
        ? 'border-sky-600/35 bg-sky-50 text-sky-800'
        : 'border-sky-400/35 bg-sky-400/15 text-sky-200'
      : vis.kind === 'unlisted'
        ? isLight
          ? 'border-amber-600/35 bg-amber-50 text-[#92400E]'
          : 'border-amber-500/35 bg-amber-500/14 text-amber-200'
        : isLight
          ? 'border-slate-900/10 bg-slate-50 text-slate-600'
          : 'border-white/10 bg-[#0D0F14] text-zinc-400';

  return (
    <article
      data-testid={`user-app-card-${record.slug}`}
      className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 transition ${
        isLight
          ? 'border-slate-900/[0.09] bg-white shadow-[0_6px_20px_rgba(15,23,42,0.03)] hover:border-slate-900/[0.18]'
          : 'border-white/[0.08] bg-[#12141A] hover:border-white/[0.16]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border ${
            isLight
              ? 'border-slate-900/10 bg-slate-50 text-[#0F172A]'
              : 'border-white/10 bg-[#171A22] text-emerald-300'
          }`}
        >
          {hasCustomIcon ? (
            <img src={resolveMediaPreviewUrl(record.iconUrl!)} alt="" className="h-full w-full object-cover" />
          ) : (
            <GadgetIcon name={record.iconName} size={19} strokeWidth={1.5} />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold tracking-tight">{record.title}</h3>
            <span className="rounded border border-current/15 px-1.5 py-0.5 font-mono text-[10px] opacity-70">
              v{record.version}
            </span>
            {record.category && (
              <span className="font-mono text-[10.5px] opacity-65">
                · {formatStoreCategoryLabel(record.category)}
              </span>
            )}
          </div>

          {record.subtitle && (
            <p className={`mt-0.5 line-clamp-1 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              {record.subtitle}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
            <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${ownerCls}`}>
              {ownership.kind === 'mine' ? (
                <User size={10.5} strokeWidth={1.6} />
              ) : ownership.kind === 'forked' ? (
                <Download size={10.5} strokeWidth={1.6} />
              ) : (
                <Sparkles size={10.5} strokeWidth={1.6} />
              )}
              <span>{ownership.label}</span>
            </span>

            {!isStarter && (
              <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${visCls}`}>
                {vis.kind === 'public_store' ? (
                  <Globe size={10.5} strokeWidth={1.6} />
                ) : vis.kind === 'unlisted' ? (
                  <Link2 size={10.5} strokeWidth={1.6} />
                ) : (
                  <Lock size={10.5} strokeWidth={1.6} />
                )}
                <span>{vis.label}</span>
                {vis.kind === 'public_store' && Number(record.installsCount ?? 0) > 0 && (
                  <span>· {record.installsCount} installs</span>
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenStudio}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
            isLight
              ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
              : 'border-white/10 bg-[#171A22] text-zinc-200 hover:bg-white/[0.09]'
          }`}
        >
          <Layers size={12} strokeWidth={1.5} />
          <span>Studio</span>
        </button>

        {onOpenBrainIde && (
          <button
            type="button"
            onClick={onOpenBrainIde}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              isLight
                ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                : 'border-white/10 bg-[#171A22] text-zinc-200 hover:bg-white/[0.09]'
            }`}
          >
            <Sliders size={12} strokeWidth={1.5} />
            <span>Brain IDE</span>
          </button>
        )}

        <button
          type="button"
          onClick={onManageShare}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
            isLight
              ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46] hover:bg-emerald-100'
              : 'border-emerald-500/35 bg-emerald-500/14 text-emerald-200 hover:bg-emerald-500/24'
          }`}
        >
          <Share2 size={12} strokeWidth={1.5} />
          <span>{vis.kind === 'public_store' ? 'Listing' : 'Share'}</span>
        </button>

        {vis.kind === 'public_store' && record.storeSlug && (
          <button
            type="button"
            title="View in Store"
            onClick={() => onOpenStoreProduct(record.storeSlug!)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              isLight
                ? 'border-sky-600/30 bg-sky-50 text-sky-800 hover:bg-sky-100'
                : 'border-sky-400/30 bg-sky-400/12 text-sky-200 hover:bg-sky-400/20'
            }`}
          >
            <Store size={12} strokeWidth={1.5} />
            <span>Store</span>
          </button>
        )}

        <button
          type="button"
          title="Open Standalone PWA"
          onClick={onOpenPwa}
          className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition ${
            isLight
              ? 'border-slate-900/12 bg-slate-50 text-[#475569] hover:text-[#0F172A]'
              : 'border-white/10 bg-[#171A22] text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <ExternalLink size={12.5} strokeWidth={1.5} />
        </button>
      </div>
    </article>
  );
};
