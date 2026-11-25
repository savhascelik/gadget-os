import React from 'react';
import type { StoreListingSummary } from '../api/types';
import { AppSquircleIcon } from './AppSquircleIcon';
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
}) => {
  const installsSuffix =
    listing.installsCount > 0
      ? ` · ${listing.installsCount.toLocaleString('en-US')} ${
          listing.installsCount === 1 ? 'install' : 'installs'
        }`
      : '';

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
      className={`group flex cursor-pointer flex-col items-start rounded-2xl p-2.5 text-left transition ${
        isLight ? 'hover:bg-slate-900/[0.04]' : 'hover:bg-white/[0.04]'
      }`}
    >
      <AppSquircleIcon
        slug={listing.storeSlug}
        iconName={listing.iconName}
        iconUrl={listing.iconUrl}
        size="xl"
        className="h-24 w-24 transition-transform duration-200 group-hover:scale-[1.03] sm:h-[104px] sm:w-[104px]"
      />

      <h3
        className={`mt-2.5 line-clamp-2 text-[13px] font-medium leading-snug tracking-[-0.01em] ${
          isLight ? 'text-[#0F172A]' : 'text-zinc-100'
        }`}
      >
        {listing.title}
      </h3>

      <p
        className={`mt-0.5 line-clamp-1 text-[11.5px] tabular-nums ${
          isLight ? 'text-slate-500' : 'text-zinc-400'
        }`}
      >
        {formatStoreCategoryLabel(listing.category)}
        {installsSuffix}
      </p>
    </article>
  );
};
