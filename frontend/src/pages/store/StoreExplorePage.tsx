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
import { StoreMediaCard } from '../../store/StoreMediaCard';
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

function sortStoreListings(items: StoreListingSummary[], sortBy: StoreSortOption): StoreListingSummary[] {
  const copy = [...items];
  if (sortBy === 'popular') return copy.sort((a, b) => b.installsCount - a.installsCount);
  if (sortBy === 'newest') return copy.reverse();
  const visionRank = (x: StoreListingSummary) =>
    x.category === 'vision_ocr' || /ocr|image|photo|receipt|multimodal|vision/i.test(`${x.title} ${x.storeDescription}`) ? 1 : 0;
  return copy.sort((a, b) => visionRank(b) - visionRank(a) || b.installsCount - a.installsCount);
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
      if (active) setAllCatalog(res.listings);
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

  const displayedListings = useMemo(() => sortStoreListings(filteredCatalog, sortBy), [filteredCatalog, sortBy]);
  const isDefaultExplore = selectedCategory === 'all' && !searchQuery.trim();
  const heroSource = allCatalog.length > 0 ? allCatalog : displayedListings;
  const featuredWorkspaces = useMemo(() => {
    const spotlightSlug = (heroSource.find((x) => x.storeSlug === 'region-ocr-snipper') ?? heroSource[0])?.storeSlug;
    const pool = displayedListings.filter((x) => x.storeSlug !== spotlightSlug);
    const seenCategories = new Set<string>();
    const picked: StoreListingSummary[] = [];
    for (const item of pool) {
      if (!seenCategories.has(item.category)) {
        seenCategories.add(item.category);
        picked.push(item);
        if (picked.length === 3) return picked;
      }
    }
    for (const item of pool) {
      if (!picked.some((p) => p.storeSlug === item.storeSlug)) {
        picked.push(item);
        if (picked.length === 3) break;
      }
    }
    return picked.length > 0 ? picked : displayedListings.slice(0, 3);
  }, [displayedListings, heroSource]);
  const filteredHeading = searchQuery.trim()
    ? `Results for "${searchQuery.trim()}"`
    : formatStoreCategoryLabel(selectedCategory);

  return (
    <div
      data-testid="store-explore-page"
      data-theme={theme}
      className={`min-h-screen w-full overflow-y-auto ${isLight ? 'bg-white text-[#0F172A]' : 'bg-[#0B0D11] text-zinc-100'}`}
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

      <main className="mx-auto max-w-7xl space-y-10 px-6 py-7">
        <StoreCategoryRail
          selectedCategory={selectedCategory}
          sortBy={sortBy}
          isLight={isLight}
          onSelectCategory={setSelectedCategory}
          onChangeSort={setSortBy}
        />

        {isDefaultExplore && heroSource.length > 0 && (
          <StoreHeroShowcase
            listings={heroSource}
            isLight={isLight}
            onSelectApp={onSelectApp}
            onOpenPwa={onOpenPwa}
          />
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-xs text-zinc-400">
            <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-emerald-500" />
            <span>Loading Store catalog...</span>
          </div>
        ) : displayedListings.length === 0 ? (
          <div className={`flex flex-col items-center justify-center rounded-2xl py-16 text-center ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
            <SearchX size={24} strokeWidth={1.5} className="mb-2 opacity-70" />
            <p className="text-sm font-medium">No applications matched your filter</p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className={`mt-3 rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                isLight
                  ? 'border-slate-900/15 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                  : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
              }`}
            >
              Reset Filters
            </button>
          </div>
        ) : isDefaultExplore ? (
          <div className="space-y-12">
            <section aria-label="Recommended for you" className="space-y-4">
              <h2 className="text-lg font-semibold tracking-tight">Recommended for you</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {displayedListings.map((item) => (
                  <StoreAppCard
                    key={item.storeSlug}
                    listing={item}
                    isLight={isLight}
                    onSelect={(selected) => onSelectApp(selected.storeSlug)}
                  />
                ))}
              </div>
            </section>

            <section aria-label="Featured workspaces" className="space-y-4">
              <h2 className="text-lg font-semibold tracking-tight">Featured workspaces</h2>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {featuredWorkspaces.map((item) => (
                  <StoreMediaCard
                    key={item.storeSlug}
                    listing={item}
                    isLight={isLight}
                    onSelect={(selected) => onSelectApp(selected.storeSlug)}
                  />
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section aria-label="Filtered Store Catalog" className="space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">{filteredHeading}</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {displayedListings.map((item) => (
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
      </main>
    </div>
  );
};
