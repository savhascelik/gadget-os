import React from 'react';
import { ArrowUpDown, Cpu, Smartphone } from 'lucide-react';
import type { StoreCategory } from '../../api/types';
import { STORE_CATEGORY_TABS } from '../../store/storeCategories';

export type StoreSortOption = 'popular' | 'newest' | 'multimodal';

export interface StoreCategoryRailProps {
  selectedCategory: StoreCategory | 'all';
  categoryCounts: Record<string, number>;
  sortBy: StoreSortOption;
  isLight: boolean;
  onSelectCategory: (cat: StoreCategory | 'all') => void;
  onChangeSort: (sort: StoreSortOption) => void;
}

export const StoreCategoryRail: React.FC<StoreCategoryRailProps> = ({
  selectedCategory,
  categoryCounts,
  sortBy,
  isLight,
  onSelectCategory,
  onChangeSort,
}) => {
  const totalCount = categoryCounts.all ?? 0;

  return (
    <aside
      aria-label="Store Categories and Filters"
      className="w-full space-y-5 lg:sticky lg:top-20 lg:w-60 lg:shrink-0"
    >
      {/* Categories Navigation */}
      <div
        className={`rounded-2xl border p-3.5 ${
          isLight
            ? 'border-slate-900/[0.09] bg-white'
            : 'border-white/[0.08] bg-[#12141A]'
        }`}
      >
        <span
          className={`mb-2.5 hidden px-2 font-mono text-[10.5px] uppercase tracking-wider lg:block ${
            isLight ? 'text-[#475569]' : 'text-zinc-400'
          }`}
        >
          Categories
        </span>

        <div
          role="tablist"
          aria-label="Store Categories"
          className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
        >
          {STORE_CATEGORY_TABS.map((cat) => {
            const active = selectedCategory === cat.id;
            const label = cat.id === 'all' ? 'All Apps' : cat.label;
            const count = cat.id === 'all' ? totalCount : (categoryCounts[cat.id] ?? 0);

            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`store-category-${cat.id}`}
                onClick={() => onSelectCategory(cat.id)}
                className={`flex shrink-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition lg:w-full ${
                  active
                    ? isLight
                      ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46]'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : isLight
                      ? 'border-transparent bg-transparent text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                      : 'border-transparent bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums ${
                    active
                      ? isLight
                        ? 'bg-emerald-600/15 text-[#065F46]'
                        : 'bg-emerald-500/20 text-emerald-200'
                      : isLight
                        ? 'bg-slate-100 text-[#475569]'
                        : 'bg-[#0B0D11] text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sort Selector */}
      <div
        className={`rounded-2xl border p-4 ${
          isLight
            ? 'border-slate-900/[0.09] bg-white'
            : 'border-white/[0.08] bg-[#12141A]'
        }`}
      >
        <label
          htmlFor="store-sort-select"
          className={`mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider ${
            isLight ? 'text-[#475569]' : 'text-zinc-400'
          }`}
        >
          <ArrowUpDown size={11.5} strokeWidth={1.5} />
          <span>Sort Catalog</span>
        </label>
        <select
          id="store-sort-select"
          aria-label="Sort Store Apps"
          data-testid="store-sort-select"
          value={sortBy}
          onChange={(e) => onChangeSort(e.target.value as StoreSortOption)}
          className={`w-full rounded-xl border px-3 py-2 text-xs font-medium focus:outline-none ${
            isLight
              ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] focus:border-emerald-600/50'
              : 'border-white/10 bg-[#0B0D11] text-zinc-100 focus:border-emerald-500/50'
          }`}
        >
          <option value="popular">Most Popular</option>
          <option value="newest">Newest</option>
          <option value="multimodal">Multimodal Vision</option>
        </select>
      </div>

      {/* Why Hybrid Store Callout */}
      <div
        className={`hidden rounded-2xl border p-4 lg:block ${
          isLight
            ? 'border-emerald-600/25 bg-emerald-50/70'
            : 'border-emerald-500/25 bg-[#0F1517]'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Cpu
            size={14}
            strokeWidth={1.5}
            className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
          />
          <span>Why Hybrid Store?</span>
        </div>
        <p
          className={`mt-2 text-xs leading-relaxed ${
            isLight ? 'text-[#334155]' : 'text-zinc-300'
          }`}
        >
          Install once. Every app executes for <strong className="font-mono">$0.00</strong> locally
          on Desktop Chrome Gemini Nano, and runs seamlessly via Hybrid Cloud Safety Net on Android
          &amp; iPhone PWAs.
        </p>
        <div
          className={`mt-3 flex items-center gap-1.5 border-t pt-2.5 font-mono text-[10.5px] ${
            isLight
              ? 'border-emerald-600/20 text-[#065F46]'
              : 'border-emerald-500/20 text-emerald-300'
          }`}
        >
          <Smartphone size={12} strokeWidth={1.5} />
          <span>Zero login wall to run or install</span>
        </div>
      </div>
    </aside>
  );
};
