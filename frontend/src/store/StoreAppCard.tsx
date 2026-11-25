import React, { useState } from 'react';
import { ArrowUpRight, Cpu, Download, Loader2, Plus } from 'lucide-react';
import { resolveMediaPreviewUrl } from '../api/storeMediaClient';
import type { StoreListingSummary } from '../api/types';
import { GadgetIcon } from '../desktop/GadgetIcon';
import { formatStoreCategoryLabel } from './storeCategories';

export interface StoreAppCardProps {
  listing: StoreListingSummary;
  isLight: boolean;
  onSelect: (listing: StoreListingSummary) => void;
  onQuickInstall?: (listing: StoreListingSummary) => Promise<void>;
}

export const StoreAppCard: React.FC<StoreAppCardProps> = ({
  listing,
  isLight,
  onSelect,
  onQuickInstall,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const showCustomImg =
    Boolean(listing.iconUrl) &&
    !imgFailed &&
    (listing.iconUrl.includes('/media/') || listing.iconUrl.startsWith('data:'));

  const handleQuickAdd = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onQuickInstall || installing) return;
    setInstalling(true);
    try {
      await onQuickInstall(listing);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <article
      role="button"
      tabIndex={0}
      data-testid={`store-card-${listing.storeSlug}`}
      onClick={() => onSelect(listing)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(listing);
        }
      }}
      className={`group flex cursor-pointer flex-col justify-between rounded-2xl border p-5 text-left transition ${
        isLight
          ? 'border-slate-900/[0.09] bg-white hover:border-emerald-600/35 hover:shadow-[0_12px_32px_rgba(15,23,42,0.06)]'
          : 'border-white/[0.08] bg-[#12141A] hover:border-emerald-500/35 hover:bg-[#161922]'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className={`flex h-[60px] w-[60px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border ${
                isLight
                  ? 'border-slate-900/10 bg-slate-50 text-[#0F172A]'
                  : 'border-white/10 bg-[#0B0D11] text-emerald-300'
              }`}
            >
              {showCustomImg ? (
                <img
                  src={resolveMediaPreviewUrl(listing.iconUrl)}
                  alt=""
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <GadgetIcon name={listing.iconName} size={26} strokeWidth={1.5} />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold tracking-tight">{listing.title}</h3>
              <p
                className={`mt-0.5 truncate font-mono text-[11px] ${
                  isLight ? 'text-[#475569]' : 'text-zinc-400'
                }`}
              >
                {listing.authorUsername ? `@${listing.authorUsername}` : listing.authorName}
              </p>
              <span
                className={`mt-1.5 inline-block whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                  isLight
                    ? 'border-slate-900/10 bg-slate-50 text-[#475569]'
                    : 'border-white/[0.08] bg-[#0B0D11] text-zinc-300'
                }`}
              >
                {formatStoreCategoryLabel(listing.category)}
              </span>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              isLight
                ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46] group-hover:bg-emerald-600/15'
                : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300 group-hover:bg-emerald-500/22'
            }`}
          >
            <span>Open</span>
            <ArrowUpRight size={12} strokeWidth={1.5} />
          </span>
        </div>

        <p
          className={`mt-3.5 line-clamp-2 text-xs leading-relaxed ${
            isLight ? 'text-[#475569]' : 'text-zinc-300'
          }`}
        >
          {listing.storeDescription || listing.subtitle}
        </p>
      </div>

      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 font-mono text-[11px] tabular-nums ${
          isLight ? 'border-slate-900/[0.07] text-[#475569]' : 'border-white/[0.07] text-zinc-400'
        }`}
      >
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1 ${
              isLight ? 'text-[#059669]' : 'text-emerald-400'
            }`}
          >
            <Cpu size={11.5} strokeWidth={1.5} />
            <span>0.00 cr</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Download size={11.5} strokeWidth={1.5} />
            <span>{listing.installsCount.toLocaleString('en-US')}</span>
          </span>
        </div>

        {onQuickInstall && (
          <button
            type="button"
            disabled={installing}
            onClick={handleQuickAdd}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[11px] font-medium transition disabled:opacity-50 ${
              isLight
                ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.1]'
            }`}
          >
            {installing ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <Plus size={11} strokeWidth={1.5} />
            )}
            <span>Add to Studio</span>
          </button>
        )}
      </div>
    </article>
  );
};
