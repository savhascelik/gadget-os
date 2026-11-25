import React from 'react';
import { Code2, Cpu, Zap } from 'lucide-react';
import type { StoreListingDetail, StoreListingSummary } from '../../api/types';
import { StoreAppCard } from '../../store/StoreAppCard';
import { formatStoreCategoryLabel } from '../../store/storeCategories';

export interface StoreHybridSpecSheetProps {
  detail: StoreListingDetail;
  relatedListings: StoreListingSummary[];
  isLight: boolean;
  onSelectApp: (storeSlug: string) => void;
}

export const StoreHybridSpecSheet: React.FC<StoreHybridSpecSheetProps> = ({
  detail,
  relatedListings,
  isLight,
  onSelectApp,
}) => {
  const cardCls = isLight
    ? 'rounded-2xl border border-slate-900/[0.09] bg-white p-6'
    : 'rounded-2xl border border-white/[0.08] bg-[#12141A] p-6';

  return (
    <div className="space-y-8">
      {/* Editorial About This App */}
      <section aria-label="About this App" className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight">About this App</h2>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
            <span
              className={`rounded-md border px-2 py-0.5 ${
                isLight
                  ? 'border-slate-900/10 bg-slate-50 text-[#475569]'
                  : 'border-white/10 bg-[#0B0D11] text-zinc-300'
              }`}
            >
              {formatStoreCategoryLabel(detail.category)}
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              {detail.nanoTaskCount} Local 3B Nano{' '}
              {detail.nanoTaskCount === 1 ? 'Task' : 'Tasks'}
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 ${
                isLight
                  ? 'border-amber-600/30 bg-amber-50 text-[#92400E]'
                  : 'border-amber-500/30 bg-amber-500/12 text-amber-200'
              }`}
            >
              {detail.masterTaskCount} Cloud Master{' '}
              {detail.masterTaskCount === 1 ? 'Escalation' : 'Escalations'}
            </span>
          </div>
        </div>

        <p
          className={`mt-3 max-w-4xl text-sm leading-relaxed ${
            isLight ? 'text-[#334155]' : 'text-zinc-300'
          }`}
        >
          {detail.storeDescription || detail.subtitle}
        </p>
      </section>

      {/* 3-Column Hybrid Brain Transparency */}
      <section aria-label="Hybrid Brain Transparency" className="space-y-3.5">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            3-Tier Hybrid Brain Architecture
          </h2>
          <p className={`mt-0.5 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
            Transparent task decomposition between deterministic browser code, local 3B Gemini Nano,
            and Cloud Master escalation.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className={cardCls}>
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
              <Code2 size={15} strokeWidth={1.5} />
              <span>Deterministic JS Built Once</span>
            </div>
            <p
              className={`mt-2.5 text-xs leading-relaxed ${
                isLight ? 'text-[#334155]' : 'text-zinc-300'
              }`}
            >
              {detail.architectSummary.deterministicJs}
            </p>
          </div>

          <div className={cardCls}>
            <div
              className={`flex items-center gap-2 text-xs font-semibold ${
                isLight ? 'text-[#059669]' : 'text-emerald-400'
              }`}
            >
              <Cpu size={15} strokeWidth={1.5} />
              <span>Taught to 3B Local Nano ($0)</span>
            </div>
            <p
              className={`mt-2.5 text-xs leading-relaxed ${
                isLight ? 'text-[#334155]' : 'text-zinc-300'
              }`}
            >
              {detail.architectSummary.taughtToNano}
            </p>
          </div>

          <div className={cardCls}>
            <div
              className={`flex items-center gap-2 text-xs font-semibold ${
                isLight ? 'text-[#D97706]' : 'text-amber-400'
              }`}
            >
              <Zap size={15} strokeWidth={1.5} />
              <span>Reserved for Cloud Master</span>
            </div>
            <p
              className={`mt-2.5 text-xs leading-relaxed ${
                isLight ? 'text-[#334155]' : 'text-zinc-300'
              }`}
            >
              {detail.architectSummary.reservedForMaster}
            </p>
          </div>
        </div>
      </section>

      {/* Related Apps Row */}
      {relatedListings.length > 0 && (
        <section aria-label="Related Hybrid Apps" className="space-y-3.5 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight">More Hybrid Applications</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            {relatedListings.map((item) => (
              <StoreAppCard
                key={item.storeSlug}
                listing={item}
                isLight={isLight}
                onSelect={(selected) => onSelectApp(selected.storeSlug)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
