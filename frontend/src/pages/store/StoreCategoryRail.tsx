import React from 'react';
import { ArrowUpDown } from 'lucide-react';
import type { StoreCategory } from '../../api/types';
import { STORE_CATEGORY_TABS } from '../../store/storeCategories';

export type StoreSortOption = 'popular' | 'newest' | 'multimodal';

export interface StoreCategoryRailProps {
  selectedCategory: StoreCategory | 'all';
  categoryCounts?: Record<string, number>;
  sortBy: StoreSortOption;
  isLight: boolean;
  onSelectCategory: (cat: StoreCategory | 'all') => void;
  onChangeSort: (sort: StoreSortOption) => void;
}

export const StoreCategoryRail: React.FC<StoreCategoryRailProps> = ({
  selectedCategory,
  sortBy,
  isLight,
  onSelectCategory,
  onChangeSort,
}) => {
  return (
    <div
      aria-label="Store Categories and Filters"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div
        role="tablist"
        aria-label="Store Categories"
        className="flex items-center gap-2 overflow-x-auto py-0.5"
      >
        {STORE_CATEGORY_TABS.map((cat) => {
          const active = selectedCategory === cat.id;
          const label = cat.id === 'all' ? 'All Apps' : cat.label;

          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`store-category-${cat.id}`}
              onClick={() => onSelectCategory(cat.id)}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                active
                  ? isLight
                    ? 'border-[#0F172A] bg-[#0F172A] text-white'
                    : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200'
                  : isLight
                    ? 'border-slate-900/12 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    : 'border-white/10 bg-[#12141A] text-zinc-400 hover:border-white/20 hover:text-zinc-100'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <ArrowUpDown
          size={13}
          strokeWidth={1.6}
          className={isLight ? 'text-slate-400' : 'text-zinc-500'}
        />
        <select
          id="store-sort-select"
          aria-label="Sort Store Apps"
          data-testid="store-sort-select"
          value={sortBy}
          onChange={(e) => onChangeSort(e.target.value as StoreSortOption)}
          className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition focus:outline-none ${
            isLight
              ? 'border-slate-900/12 bg-white text-slate-700 hover:bg-slate-50 focus:border-slate-900/30'
              : 'border-white/10 bg-[#12141A] text-zinc-200 hover:border-white/20 focus:border-emerald-500/45'
          }`}
        >
          <option value="popular">Most Popular</option>
          <option value="newest">Newest</option>
          <option value="multimodal">Multimodal Vision</option>
        </select>
      </div>
    </div>
  );
};
