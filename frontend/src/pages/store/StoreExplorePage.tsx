import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, SearchX } from 'lucide-react';
import {
  backendClient,
  type CreditWallet,
  type DesktopGadgetRecord,
  type SessionState,
  type StoreCategory,
  type StoreListingSummary,
} from '../../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../../config/env';
import type { NanoStatusKind } from '../../desktop/MenuBar';
import type { UiDictionary } from '../../i18n/en';
import { StoreAppCard } from '../../store/StoreAppCard';
import { formatStoreCategoryLabel } from '../../store/storeCategories';
import { StorePlatformHeader } from '../StorePlatformHeader';
import { StoreCategoryRail, type StoreSortOption } from './StoreCategoryRail';
import { StoreHeroShowcase } from './StoreHeroShowcase';

export interface StoreExplorePageProps {
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  session: SessionState | null;
  onSessionChange: (next: SessionState) => void;
  onWalletSync?: (wallet: CreditWallet) => void;
  onNavigateStudio: () => void;
  onNavigateAuth: (tab?: 'signin' | 'signup') => void;
  onSelectApp: (storeSlug: string) => void;
  onOpenPwa: (storeSlug: string) => void;
  onInstalledGadget: (gadget: DesktopGadgetRecord) => void;
}

function sortStoreListings(
  items: StoreListingSummary[],
  sortBy: StoreSortOption
): StoreListingSummary[] {
  const copy = [...items];
  if (sortBy === 'popular') {
    return copy.sort((a, b) => b.installsCount - a.installsCount);
  }
  if (sortBy === 'newest') {
    return copy.reverse();
  }
  return copy.sort((a, b) => {
    const aVision =
      a.category === 'vision_ocr' ||
      /ocr|image|photo|receipt|multimodal|vision/i.test(`${a.title} ${a.storeDescription}`)
        ? 1
        : 0;
    const bVision =
      b.category === 'vision_ocr' ||
      /ocr|image|photo|receipt|multimodal|vision/i.test(`${b.title} ${b.storeDescription}`)
        ? 1
        : 0;
    if (bVision !== aVision) return bVision - aVision;
    return b.installsCount - a.installsCount;
  });
}

export const StoreExplorePage: React.FC<StoreExplorePageProps> = ({
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  session,
  onSessionChange,
  onWalletSync,
  onNavigateStudio,
  onNavigateAuth,
  onSelectApp,
  onOpenPwa,
  onInstalledGadget,
}) => {
  const isLight = theme === 'light';
  const [selectedCategory, setSelectedCategory] = useState<StoreCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<StoreSortOption>('popular');
  const [allCatalog, setAllCatalog] = useState<StoreListingSummary[]>([]);
  const [filteredCatalog, setFilteredCatalog] = useState<StoreListingSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void backendClient.fetchStoreListings({}).then((res) => {
      if (!active) return;
      setAllCatalog(res.listings);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadFiltered = useCallback(async (category: StoreCategory | 'all', q: string) => {
    setLoading(true);
    try {
      const res = await backendClient.fetchStoreListings({
        category: category === 'all' ? undefined : category,
        q: q.trim() || undefined,
      });
      setFilteredCatalog(res.listings);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFiltered(selectedCategory, searchQuery);
  }, [loadFiltered, searchQuery, selectedCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allCatalog.length };
    for (const item of allCatalog) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [allCatalog]);

  const displayedListings = useMemo(
    () => sortStoreListings(filteredCatalog, sortBy),
    [filteredCatalog, sortBy]
  );

  const handleQuickInstall = useCallback(
    async (item: StoreListingSummary) => {
      const res = await backendClient.installStoreGadget(item.storeSlug);
      onInstalledGadget(res.gadget);
    },
    [onInstalledGadget]
  );

  const activeHeading =
    selectedCategory === 'all'
      ? 'All Hybrid Applications'
      : formatStoreCategoryLabel(selectedCategory);

  return (
    <div
      data-testid="store-explore-page"
      data-theme={theme}
      className={`min-h-screen w-full overflow-y-auto ${
        isLight ? 'bg-[#F8FAFC] text-[#0F172A]' : 'bg-[#0B0D11] text-zinc-100'
      }`}
    >
      <StorePlatformHeader
        cfg={cfg}
        dict={dict}
        theme={theme}
        onToggleTheme={onToggleTheme}
        nanoStatus={nanoStatus}
        session={session}
        activeSection="store"
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        onNavigateStore={() => {
          setSelectedCategory('all');
          setSearchQuery('');
        }}
        onNavigateStudio={onNavigateStudio}
        onNavigateAuth={onNavigateAuth}
        onSessionChange={onSessionChange}
        onWalletSync={onWalletSync}
      />

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
        {!searchQuery.trim() && allCatalog.length > 0 && (
          <StoreHeroShowcase
            listings={allCatalog}
            isLight={isLight}
            onSelectApp={onSelectApp}
            onOpenPwa={onOpenPwa}
          />
        )}

        <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
          <StoreCategoryRail
            selectedCategory={selectedCategory}
            categoryCounts={categoryCounts}
            sortBy={sortBy}
            isLight={isLight}
            onSelectCategory={setSelectedCategory}
            onChangeSort={setSortBy}
          />

          <section aria-label="Gadget Store Catalog" className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">{activeHeading}</h2>
                <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                  Install once. Runs $0.00 locally on Desktop Gemini Nano or seamlessly via Hybrid
                  Safety Net on Android &amp; iPhone.
                </p>
              </div>
              <span
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs tabular-nums ${
                  isLight
                    ? 'border-slate-900/10 bg-white text-[#475569]'
                    : 'border-white/[0.08] bg-[#12141A] text-zinc-300'
                }`}
              >
                {displayedListings.length} {displayedListings.length === 1 ? 'app' : 'apps'}
              </span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/[0.06] py-16 text-xs text-zinc-400">
                <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-emerald-400" />
                <span>Loading Gadget Store catalog...</span>
              </div>
            ) : displayedListings.length === 0 ? (
              <div
                className={`flex flex-col items-center justify-center rounded-2xl border py-16 text-center ${
                  isLight
                    ? 'border-slate-900/[0.08] bg-white text-[#475569]'
                    : 'border-white/[0.08] bg-[#12141A] text-zinc-400'
                }`}
              >
                <SearchX size={24} strokeWidth={1.5} className="mb-2 text-zinc-500" />
                <p className="text-sm font-medium">No Store applications matched your filter</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                  }}
                  className="mt-3 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {displayedListings.map((item) => (
                  <StoreAppCard
                    key={item.storeSlug}
                    listing={item}
                    isLight={isLight}
                    onSelect={(selected) => onSelectApp(selected.storeSlug)}
                    onQuickInstall={handleQuickInstall}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
