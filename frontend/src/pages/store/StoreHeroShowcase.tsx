import React from 'react';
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

export const StoreHeroShowcase: React.FC<StoreHeroShowcaseProps> = ({
  listings,
  onSelectApp,
  onOpenPwa,
}) => {
  if (listings.length === 0) return null;

  const spotlight =
    listings.find((item) => item.storeSlug === 'region-ocr-snipper') ?? listings[0];

  const authorLabel = spotlight.authorUsername
    ? `@${spotlight.authorUsername}`
    : spotlight.authorName;

  const installsSuffix =
    spotlight.installsCount > 0
      ? ` · ${spotlight.installsCount.toLocaleString('en-US')} installed`
      : '';

  return (
    <section
      aria-label="Featured Hybrid Apps Showcase"
      data-testid="store-hero-showcase"
      className="grid grid-cols-1 items-center gap-8 overflow-hidden rounded-[24px] border border-white/[0.08] bg-[#0F131A] p-6 text-white sm:p-8 lg:grid-cols-12 lg:p-10"
    >
      <div className="flex flex-col justify-between lg:col-span-7">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            {spotlight.title}
          </h1>
          <p className="mt-2.5 line-clamp-2 max-w-xl text-sm leading-relaxed text-zinc-300">
            {spotlight.storeDescription || spotlight.subtitle}
          </p>
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="flex items-center gap-3.5">
            <AppSquircleIcon
              slug={spotlight.storeSlug}
              iconName={spotlight.iconName}
              iconUrl={spotlight.iconUrl}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white">{authorLabel}</p>
              <p className="mt-0.5 truncate text-xs tabular-nums text-zinc-400">
                {formatStoreCategoryLabel(spotlight.category)}
                {installsSuffix}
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
        <StoreArtworkBanner
          listing={spotlight}
          className="rounded-2xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
        />
      </div>
    </section>
  );
};
