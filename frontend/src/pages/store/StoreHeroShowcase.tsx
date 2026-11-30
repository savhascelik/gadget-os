import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { StoreListingSummary } from '../../api/types';
import { AppSquircleIcon } from '../../store/AppSquircleIcon';
import { StoreArtworkBanner } from '../../store/StoreArtworkBanner';
import { formatStoreCategoryLabel } from '../../store/storeCategories';

export interface StoreHeroShowcaseProps {
  listings: StoreListingSummary[];
  isLight: boolean;
  onSelectApp: (storeSlug: string) => void;
  onOpenPwa: (storeSlug: string) => void;
}

export const HERO_PRIORITY_SLUGS = [
  'excel-slide-sql-workbench',
  'stream-chat-catcher',
  'calorie-vision-studio',
] as const;

export function selectTopHeroListings(listings: StoreListingSummary[]): StoreListingSummary[] {
  const picked: StoreListingSummary[] = [];
  for (const slug of HERO_PRIORITY_SLUGS) {
    const match = listings.find((item) => item.storeSlug === slug);
    if (match && !picked.some((p) => p.storeSlug === match.storeSlug)) picked.push(match);
  }
  for (const item of listings) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.storeSlug === item.storeSlug)) picked.push(item);
  }
  return picked;
}

export const StoreHeroShowcase: React.FC<StoreHeroShowcaseProps> = ({
  listings,
  onSelectApp,
  onOpenPwa,
}) => {
  const slides = useMemo(() => selectTopHeroListings(listings), [listings]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;

  useEffect(() => {
    if (slides.length <= 1 || paused) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  if (slides.length === 0) return null;

  const spotlight = slides[safeIndex];
  const authorLabel = spotlight.authorUsername ? `@${spotlight.authorUsername}` : spotlight.authorName;
  const installsSuffix =
    spotlight.installsCount > 0 ? ` · ${spotlight.installsCount.toLocaleString('en-US')} installed` : '';

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  return (
    <section
      aria-label="Featured Hybrid Apps Showcase"
      data-testid="store-hero-showcase"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-[24px] border border-white/[0.08] bg-[#0F131A] p-6 text-white sm:p-8 lg:p-10"
    >
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-300">
              <span>Featured Spotlight {safeIndex + 1} / {slides.length}</span>
              <span className="text-emerald-500/50">·</span>
              <span>Local Gemini Nano ($0.00)</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{spotlight.title}</h1>
            <p className="mt-2.5 line-clamp-2 max-w-xl text-sm leading-relaxed text-zinc-300">
              {spotlight.storeDescription || spotlight.subtitle}
            </p>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-4 sm:gap-5">
            <div className="flex items-center gap-3.5">
              <AppSquircleIcon slug={spotlight.storeSlug} iconName={spotlight.iconName} iconUrl={spotlight.iconUrl} size="md" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">{authorLabel}</p>
                <p className="mt-0.5 truncate text-xs tabular-nums text-zinc-400">
                  {formatStoreCategoryLabel(spotlight.category)}{installsSuffix}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:ml-2">
              <button
                type="button"
                data-testid="hero-open-app-btn"
                onClick={() => onSelectApp(spotlight.storeSlug)}
                className="rounded-full bg-emerald-500 px-5 py-2 text-xs font-semibold text-[#04130D] transition hover:bg-emerald-400"
              >
                Open App
              </button>
              <button
                type="button"
                data-testid="hero-install-pwa-btn"
                onClick={() => onOpenPwa(spotlight.storeSlug)}
                className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition hover:bg-white/[0.12]"
              >
                Install PWA
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <StoreArtworkBanner listing={spotlight} className="rounded-2xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.45)]" />
        </div>
      </div>

      {slides.length > 1 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Featured Spotlight Slides">
            {slides.map((slide, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={slide.storeSlug}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`hero-slide-dot-${idx}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium transition ${
                    active ? 'bg-white/15 text-white ring-1 ring-emerald-400/40' : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                  <span className="max-w-[180px] truncate">{slide.title}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous featured app"
              data-testid="hero-slide-prev"
              onClick={goPrev}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
            >
              <ChevronLeft size={14} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              aria-label="Next featured app"
              data-testid="hero-slide-next"
              onClick={goNext}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
            >
              <ChevronRight size={14} strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
