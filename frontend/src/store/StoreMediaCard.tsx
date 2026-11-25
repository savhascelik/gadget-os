import React from 'react';
import type { StoreListingSummary } from '../api/types';
import { AppSquircleIcon } from './AppSquircleIcon';
import { StoreArtworkBanner } from './StoreArtworkBanner';
import { formatStoreCategoryLabel } from './storeCategories';

export interface StoreMediaCardProps {
  listing: StoreListingSummary;
  isLight: boolean;
  onSelect: (listing: StoreListingSummary) => void;
}

export const StoreMediaCard: React.FC<StoreMediaCardProps> = ({
  listing,
  isLight,
  onSelect,
}) => {
  const installsText =
    listing.installsCount > 0
      ? ` · ${listing.installsCount.toLocaleString('en-US')} ${
          listing.installsCount === 1 ? 'install' : 'installs'
        }`
      : '';

  return (
    <article
      role="button"
      tabIndex={0}
      data-testid={`store-media-card-${listing.storeSlug}`}
      onClick={() => onSelect(listing)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(listing);
        }
      }}
      className={`group flex cursor-pointer flex-col rounded-2xl p-2 text-left transition ${
        isLight ? 'hover:bg-slate-900/[0.035]' : 'hover:bg-white/[0.035]'
      }`}
    >
      <StoreArtworkBanner
        listing={listing}
        className="overflow-hidden rounded-2xl transition-transform duration-200 group-hover:scale-[1.01]"
      />

      <div className="mt-3 flex items-center gap-3 px-0.5">
        <AppSquircleIcon
          slug={listing.storeSlug}
          iconName={listing.iconName}
          iconUrl={listing.iconUrl}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <h3
            className={`truncate text-sm font-medium tracking-[-0.01em] ${
              isLight ? 'text-[#0F172A]' : 'text-zinc-100'
            }`}
          >
            {listing.title}
          </h3>
          <p
            className={`mt-0.5 truncate text-xs tabular-nums ${
              isLight ? 'text-slate-500' : 'text-zinc-400'
            }`}
          >
            {formatStoreCategoryLabel(listing.category)}
            {installsText}
          </p>
        </div>
      </div>
    </article>
  );
};
