import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, Code2, Cpu, Download, Shield, Smartphone } from 'lucide-react';
import { resolveMediaPreviewUrl } from '../../api/storeMediaClient';
import type { StoreListingSummary } from '../../api/types';
import { GadgetIcon } from '../../desktop/GadgetIcon';
import { formatStoreCategoryLabel } from '../../store/storeCategories';

export interface StoreHeroShowcaseProps {
  listings: StoreListingSummary[];
  isLight: boolean;
  onSelectApp: (storeSlug: string) => void;
  onOpenPwa: (storeSlug: string) => void;
}

export const StoreHeroShowcase: React.FC<StoreHeroShowcaseProps> = ({
  listings,
  isLight,
  onSelectApp,
  onOpenPwa,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  if (listings.length === 0) return null;

  const spotlight =
    listings.find((item) => item.storeSlug === 'region-ocr-snipper') ?? listings[0];
  const topPicks = listings.filter((item) => item.storeSlug !== spotlight.storeSlug).slice(0, 3);
  const showHeroCustomImg =
    Boolean(spotlight.iconUrl) &&
    !heroImgFailed &&
    (spotlight.iconUrl.includes('/media/') || spotlight.iconUrl.startsWith('data:'));

  const metricBoxCls = isLight
    ? 'rounded-xl border border-slate-900/[0.08] bg-slate-50 p-3'
    : 'rounded-xl border border-white/[0.07] bg-[#0B0D11] p-3';

  return (
    <section
      aria-label="Featured Hybrid Apps Showcase"
      data-testid="store-hero-showcase"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      <div
        className={`flex flex-col justify-between rounded-2xl border p-6 sm:p-7 lg:col-span-7 ${
          isLight
            ? 'border-slate-900/[0.09] bg-white shadow-[0_14px_38px_rgba(15,23,42,0.05)]'
            : 'border-white/[0.08] bg-[#12141A]'
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 uppercase tracking-wider ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              <Cpu size={11} strokeWidth={1.5} />
              <span>FEATURED HYBRID APP</span>
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 ${
                isLight
                  ? 'border-slate-900/10 bg-slate-50 text-[#475569]'
                  : 'border-white/10 bg-[#0B0D11] text-zinc-300'
              }`}
            >
              0.00 cr On-Device Runtime
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
                isLight
                  ? 'border-sky-600/30 bg-sky-50 text-sky-800'
                  : 'border-sky-400/30 bg-sky-400/10 text-sky-200'
              }`}
            >
              <Smartphone size={11} strokeWidth={1.5} />
              <span>Installable Offline PWA</span>
            </span>
          </div>

          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start">
            <span
              className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border ${
                isLight
                  ? 'border-slate-900/10 bg-slate-50 text-[#0F172A]'
                  : 'border-white/10 bg-[#0B0D11] text-emerald-300'
              }`}
            >
              {showHeroCustomImg ? (
                <img
                  src={resolveMediaPreviewUrl(spotlight.iconUrl)}
                  alt=""
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <GadgetIcon name={spotlight.iconName} size={36} strokeWidth={1.5} />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-[26px]">
                {spotlight.title}
              </h1>
              <p className={`mt-1 font-mono text-xs tabular-nums ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                {spotlight.authorUsername ? `@${spotlight.authorUsername}` : spotlight.authorName} ·{' '}
                {formatStoreCategoryLabel(spotlight.category)} ·{' '}
                {spotlight.installsCount.toLocaleString('en-US')} installs
              </p>
              <p className={`mt-3 text-sm leading-relaxed ${isLight ? 'text-[#334155]' : 'text-zinc-300'}`}>
                {spotlight.storeDescription || spotlight.subtitle}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className={metricBoxCls}>
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-400">
                <Cpu size={12} strokeWidth={1.5} />
                <span>Local 3B Nano</span>
              </div>
              <p className={`mt-1 text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                {spotlight.nanoTaskCount} grammar-locked tasks at $0.00
              </p>
            </div>
            <div className={metricBoxCls}>
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-sky-400">
                <Code2 size={12} strokeWidth={1.5} />
                <span>Deterministic JS</span>
              </div>
              <p className={`mt-1 text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Compiled once by Cloud Architect
              </p>
            </div>
            <div className={metricBoxCls}>
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-amber-400">
                <Shield size={12} strokeWidth={1.5} />
                <span>Strict Sandbox</span>
              </div>
              <p className={`mt-1 text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                CSP connect-src &apos;none&apos; isolation
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="hero-open-app-btn"
            onClick={() => onSelectApp(spotlight.storeSlug)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${
              isLight
                ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-emerald-500/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
            }`}
          >
            <span>Open App Page</span>
            <ArrowRight size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            data-testid="hero-install-pwa-btn"
            onClick={() => onOpenPwa(spotlight.storeSlug)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition ${
              isLight
                ? 'border-slate-900/15 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                : 'border-white/12 bg-white/[0.04] text-zinc-100 hover:bg-white/[0.09]'
            }`}
          >
            <Smartphone size={14} strokeWidth={1.5} />
            <span>Install PWA</span>
          </button>
        </div>
      </div>

      <div
        className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 lg:col-span-5 ${
          isLight ? 'border-slate-900/[0.09] bg-white' : 'border-white/[0.08] bg-[#12141A]'
        }`}
      >
        <div className="flex items-center justify-between">
          <div>
            <span className={`font-mono text-[10.5px] uppercase tracking-wider ${isLight ? 'text-[#059669]' : 'text-emerald-400'}`}>
              TOP PICKS &amp; TRENDING
            </span>
            <h2 className="mt-0.5 text-base font-semibold tracking-tight">Zero-Cost Everyday Micro-Apps</h2>
          </div>
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] ${
              isLight ? 'border-slate-900/10 bg-slate-50 text-[#475569]' : 'border-white/10 bg-[#0B0D11] text-zinc-400'
            }`}
          >
            $0.00 Local
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          {topPicks.map((item) => (
            <button
              key={item.storeSlug}
              type="button"
              onClick={() => onSelectApp(item.storeSlug)}
              className={`group flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                isLight
                  ? 'border-slate-900/[0.08] bg-slate-50/75 hover:border-emerald-600/35 hover:bg-white'
                  : 'border-white/[0.07] bg-[#0B0D11] hover:border-emerald-500/35 hover:bg-[#161922]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                    isLight ? 'border-slate-900/10 bg-white text-[#0F172A]' : 'border-white/10 bg-[#12141A] text-emerald-300'
                  }`}
                >
                  <GadgetIcon name={item.iconName} size={20} strokeWidth={1.5} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold tracking-tight">{item.title}</p>
                  <p className={`mt-0.5 truncate text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                    {formatStoreCategoryLabel(item.category)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums">
                <span className={isLight ? 'text-[#475569]' : 'text-zinc-400'}>
                  <Download size={10.5} strokeWidth={1.5} className="mr-1 inline" />
                  {item.installsCount.toLocaleString('en-US')}
                </span>
                <ArrowUpRight size={14} strokeWidth={1.5} className={isLight ? 'text-[#059669]' : 'text-emerald-400'} />
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
