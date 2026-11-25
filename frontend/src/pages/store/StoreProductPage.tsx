import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Cpu, Download, Loader2, Play, Plus, Smartphone } from 'lucide-react';
import {
  backendClient,
  resolveMediaPreviewUrl,
  type CreditWallet,
  type DesktopGadgetRecord,
  type SessionState,
  type StoreListingDetail,
  type StoreListingSummary,
} from '../../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../../config/env';
import { GadgetIcon } from '../../desktop/GadgetIcon';
import type { NanoStatusKind } from '../../desktop/MenuBar';
import type { UiDictionary } from '../../i18n/en';
import type { GadgetSandboxHostProps, OsMeshBus, ToolRegistry } from '../../runtime';
import { formatStoreCategoryLabel } from '../../store/storeCategories';
import { StorePlatformHeader } from '../StorePlatformHeader';
import { StoreHybridSpecSheet } from './StoreHybridSpecSheet';
import { StoreProductMediaStage, type ProductMediaStageTab } from './StoreProductMediaStage';

export interface StoreProductPageProps {
  slug: string;
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  session: SessionState | null;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
  onSessionChange: (next: SessionState) => void;
  onWalletSync?: (wallet: CreditWallet) => void;
  onNavigateStore: () => void;
  onNavigateStudio: () => void;
  onNavigateAuth: (tab?: 'signin' | 'signup') => void;
  onSelectApp: (storeSlug: string) => void;
  onOpenPwa: (storeSlug: string) => void;
  onInstalledGadget: (gadget: DesktopGadgetRecord) => void;
}

export const StoreProductPage: React.FC<StoreProductPageProps> = ({
  slug,
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  session,
  meshBus,
  toolRegistry,
  nanoExecutor,
  masterExecutor,
  onSessionChange,
  onWalletSync,
  onNavigateStore,
  onNavigateStudio,
  onNavigateAuth,
  onSelectApp,
  onOpenPwa,
  onInstalledGadget,
}) => {
  const isLight = theme === 'light';
  const [detail, setDetail] = useState<StoreListingDetail | null>(null);
  const [related, setRelated] = useState<StoreListingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stageTab, setStageTab] = useState<ProductMediaStageTab>('live');
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setImgFailed(false);
    setErrorMsg(null);
    Promise.all([backendClient.fetchStoreDetail(slug), backendClient.fetchStoreListings({})]).then(
      ([fetchedDetail, catalog]) => {
        if (!active) return;
        setDetail(fetchedDetail);
        if (fetchedDetail) {
          setStageTab('live');
          if (typeof document !== 'undefined') document.title = `${fetchedDetail.title} — ${cfg.appName} Store`;
        }
        setRelated(catalog.listings.filter((item) => item.storeSlug !== slug).slice(0, 3));
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, [cfg.appName, slug]);

  const handleAddToStudio = async () => {
    if (!detail || installing) return;
    setInstalling(true);
    setErrorMsg(null);
    try {
      const res = await backendClient.installStoreGadget(detail.storeSlug);
      onInstalledGadget(res.gadget);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setInstalling(false);
    }
  };

  const handleUseLiveBelow = () => {
    setStageTab('live');
    stageRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const showCustomImg =
    Boolean(detail?.iconUrl) &&
    !imgFailed &&
    (detail!.iconUrl.includes('/media/') || detail!.iconUrl.startsWith('data:'));

  return (
    <div
      data-testid="store-product-page"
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
        onNavigateStore={onNavigateStore}
        onNavigateStudio={onNavigateStudio}
        onNavigateAuth={onNavigateAuth}
        onSessionChange={onSessionChange}
        onWalletSync={onWalletSync}
      />

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-xs text-zinc-400">
            <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-emerald-400" />
            <span>Loading application product page...</span>
          </div>
        ) : !detail ? (
          <div
            className={`mx-auto max-w-lg rounded-2xl border p-8 text-center ${
              isLight ? 'border-slate-900/[0.09] bg-white' : 'border-white/[0.08] bg-[#12141A]'
            }`}
          >
            <h1 className="text-base font-semibold">Application Not Found</h1>
            <p className={`mt-1.5 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              No public Store listing matched &ldquo;{slug}&rdquo;.
            </p>
            <button
              type="button"
              onClick={onNavigateStore}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <ArrowLeft size={13} strokeWidth={1.5} />
              <span>Back to App Store</span>
            </button>
          </div>
        ) : (
          <>
            <nav aria-label="Breadcrumb" className={`flex flex-wrap items-center gap-1.5 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              <button type="button" onClick={onNavigateStore} className="font-medium hover:text-emerald-400">
                App Store
              </button>
              <ChevronRight size={13} strokeWidth={1.5} />
              <button type="button" onClick={onNavigateStore} className="hover:text-emerald-400">
                {formatStoreCategoryLabel(detail.category)}
              </button>
              <ChevronRight size={13} strokeWidth={1.5} />
              <span className={isLight ? 'font-medium text-[#0F172A]' : 'font-medium text-zinc-200'}>{detail.title}</span>
            </nav>

            <section
              data-testid={`store-detail-${detail.storeSlug}`}
              className={`flex flex-col justify-between gap-6 rounded-2xl border p-6 sm:p-7 lg:flex-row lg:items-center ${
                isLight ? 'border-slate-900/[0.09] bg-white shadow-[0_14px_36px_rgba(15,23,42,0.05)]' : 'border-white/[0.08] bg-[#12141A]'
              }`}
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <span
                  className={`flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border ${
                    isLight ? 'border-slate-900/10 bg-slate-50 text-[#0F172A]' : 'border-white/10 bg-[#0B0D11] text-emerald-300'
                  }`}
                >
                  {showCustomImg ? (
                    <img src={resolveMediaPreviewUrl(detail.iconUrl)} alt="" onError={() => setImgFailed(true)} className="h-full w-full object-cover" />
                  ) : (
                    <GadgetIcon name={detail.iconName} size={40} strokeWidth={1.5} />
                  )}
                </span>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{detail.title}</h1>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                        isLight ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46]' : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      <Cpu size={11} strokeWidth={1.5} />
                      <span>0.00 cr · Runs Locally</span>
                    </span>
                  </div>
                  <p className={`mt-1.5 text-sm ${isLight ? 'text-[#475569]' : 'text-zinc-300'}`}>{detail.subtitle}</p>
                  <div className={`mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                    <span>
                      By <strong className={isLight ? 'text-[#0F172A]' : 'text-zinc-200'}>{detail.authorUsername ? `@${detail.authorUsername}` : detail.authorName}</strong>
                    </span>
                    <span>·</span>
                    <span>v{detail.version}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Download size={12} strokeWidth={1.5} />
                      <span>{detail.installsCount.toLocaleString('en-US')} installs</span>
                    </span>
                    <span>·</span>
                    <span>Desktop GPU · Android &amp; iOS PWA</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={installing}
                  data-testid="store-install-workspace-btn"
                  onClick={handleAddToStudio}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                    isLight ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700' : 'border-emerald-500/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                  }`}
                >
                  {installing ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} strokeWidth={1.5} />}
                  <span>Add to Build Studio</span>
                </button>
                <button
                  type="button"
                  data-testid="store-open-pwa-btn"
                  onClick={() => onOpenPwa(detail.storeSlug)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-medium transition ${
                    isLight ? 'border-sky-600/35 bg-sky-50 text-sky-800 hover:bg-sky-100' : 'border-sky-400/40 bg-sky-400/12 text-sky-200 hover:bg-sky-400/22'
                  }`}
                >
                  <Smartphone size={14} strokeWidth={1.5} />
                  <span>Install App (PWA)</span>
                </button>
                <button
                  type="button"
                  data-testid="store-use-live-btn"
                  onClick={handleUseLiveBelow}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                    isLight ? 'border-slate-900/15 bg-slate-50 text-[#0F172A] hover:bg-slate-100' : 'border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.09]'
                  }`}
                >
                  <Play size={13} strokeWidth={1.5} />
                  <span>Use Live Below</span>
                </button>
              </div>
            </section>

            {errorMsg && (
              <div role="alert" className="rounded-xl border border-red-500/35 bg-red-500/12 px-4 py-3 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <StoreProductMediaStage
              detail={detail}
              theme={theme}
              activeTab={stageTab}
              onTabChange={setStageTab}
              stageRef={stageRef}
              meshBus={meshBus}
              toolRegistry={toolRegistry}
              nanoExecutor={nanoExecutor}
              masterExecutor={masterExecutor}
            />

            <StoreHybridSpecSheet
              detail={detail}
              relatedListings={related}
              isLight={isLight}
              onSelectApp={onSelectApp}
            />
          </>
        )}
      </main>
    </div>
  );
};
