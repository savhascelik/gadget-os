import React, { useMemo } from 'react';
import { ArrowLeft, Cpu, Link2, Smartphone, Store, Zap } from 'lucide-react';
import {
  resolveMediaPreviewUrl,
  type CreditWallet,
  type DesktopGadgetRecord,
  type SessionState,
} from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import { GadgetIcon } from '../desktop/GadgetIcon';
import type { NanoStatusKind } from '../desktop/MenuBar';
import type { UiDictionary } from '../i18n/en';
import { PublishStoreFormTab } from '../store/PublishStoreFormTab';
import { UnlistedShareTab } from '../store/UnlistedShareTab';
import { StorePlatformHeader } from './StorePlatformHeader';

export interface PublishGadgetPageProps {
  gadgetId: string;
  gadgets: DesktopGadgetRecord[];
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  session: SessionState | null;
  onSessionChange: (next: SessionState) => void;
  onWalletSync?: (wallet: CreditWallet) => void;
  onRecordUpdated: (previousId: string, updated: DesktopGadgetRecord) => void;
  onRequireAuthForPublish: (record: DesktopGadgetRecord) => void;
  onNavigateStore: () => void;
  onNavigateStudio: () => void;
  onNavigateAuth: (tab?: 'signin' | 'signup') => void;
  onOpenStoreProduct: (storeSlug: string) => void;
  onNavigateSharedPreview: (shareSlug: string) => void;
  onOpenPwa: (slug: string) => void;
}

export const PublishGadgetPage: React.FC<PublishGadgetPageProps> = ({
  gadgetId,
  gadgets,
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  session,
  onSessionChange,
  onWalletSync,
  onRecordUpdated,
  onRequireAuthForPublish,
  onNavigateStore,
  onNavigateStudio,
  onNavigateAuth,
  onOpenStoreProduct,
  onNavigateSharedPreview,
  onOpenPwa,
}) => {
  const isLight = theme === 'light';

  const record = useMemo(
    () =>
      gadgets.find(
        (g) =>
          g.id === gadgetId ||
          g.slug.toLowerCase() === gadgetId.toLowerCase()
      ) ?? null,
    [gadgetId, gadgets]
  );

  const cardCls = isLight
    ? 'rounded-2xl border border-slate-900/[0.09] bg-white p-6 shadow-[0_12px_32px_rgba(15,23,42,0.04)]'
    : 'rounded-2xl border border-white/[0.08] bg-[#12141A] p-6';

  const showCustomImg =
    Boolean(record?.iconUrl) &&
    (record!.iconUrl!.includes('/media/') || record!.iconUrl!.startsWith('data:'));

  return (
    <div
      data-testid="publish-gadget-page"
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
        activeSection="publish"
        onNavigateStore={onNavigateStore}
        onNavigateStudio={onNavigateStudio}
        onNavigateAuth={onNavigateAuth}
        onSessionChange={onSessionChange}
        onWalletSync={onWalletSync}
      />

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              data-testid="publish-back-studio-btn"
              onClick={onNavigateStudio}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                isLight
                  ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                  : 'border-white/10 bg-[#12141A] text-zinc-300 hover:bg-white/[0.07] hover:text-zinc-100'
              }`}
            >
              <ArrowLeft size={13} strokeWidth={1.5} />
              <span>Back to Build Studio</span>
            </button>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight">
              Publish &amp; Share Studio
            </h1>
            <p className={`mt-1 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              Manage cryptographic unlisted links or publish your Hybrid AI Gadget to the public
              App Store.
            </p>
          </div>
        </div>

        {!record ? (
          <div className={cardCls}>
            <h2 className="text-base font-semibold">Gadget Not Found in Workspace</h2>
            <p className={`mt-1 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              No workspace Gadget matched &ldquo;{gadgetId}&rdquo;.
            </p>
            <button
              type="button"
              onClick={onNavigateStudio}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <ArrowLeft size={13} strokeWidth={1.5} />
              <span>Return to Build Studio</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Left Column: Gadget Summary + Unlisted Share */}
            <div className="space-y-6 lg:col-span-5">
              <section aria-label="Gadget Summary" className={cardCls}>
                <div className="flex items-start gap-4">
                  <span
                    className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border ${
                      isLight
                        ? 'border-slate-900/10 bg-slate-50 text-[#0F172A]'
                        : 'border-white/10 bg-[#0B0D11] text-emerald-300'
                    }`}
                  >
                    {showCustomImg ? (
                      <img
                        src={resolveMediaPreviewUrl(record.iconUrl!)}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <GadgetIcon name={record.iconName} size={28} strokeWidth={1.5} />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold tracking-tight">
                        {record.title}
                      </h2>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] tabular-nums ${
                          isLight
                            ? 'border-slate-900/10 bg-slate-50 text-[#475569]'
                            : 'border-white/10 bg-[#0B0D11] text-zinc-400'
                        }`}
                      >
                        v{record.version}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        isLight ? 'text-[#475569]' : 'text-zinc-400'
                      }`}
                    >
                      {record.subtitle}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${
                      isLight
                        ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                        : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                    }`}
                  >
                    <Cpu size={11.5} strokeWidth={1.5} />
                    <span>{record.spec.nanoTasks.length} Nano Tasks ($0)</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${
                      isLight
                        ? 'border-amber-600/30 bg-amber-50 text-[#92400E]'
                        : 'border-amber-500/30 bg-amber-500/12 text-amber-200'
                    }`}
                  >
                    <Zap size={11.5} strokeWidth={1.5} />
                    <span>{record.spec.masterTasks?.length ?? 0} Master Tasks</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenPwa(record.storeSlug || record.slug)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-sans text-[11px] font-medium ${
                      isLight
                        ? 'border-sky-600/30 bg-sky-50 text-sky-800 hover:bg-sky-100'
                        : 'border-sky-400/30 bg-sky-400/10 text-sky-200 hover:bg-sky-400/20'
                    }`}
                  >
                    <Smartphone size={11.5} strokeWidth={1.5} />
                    <span>Open PWA</span>
                  </button>
                </div>
              </section>

              <section aria-label="Visibility and Unlisted Share" className={cardCls}>
                <div className="mb-4 flex items-center gap-2">
                  <Link2 size={15} strokeWidth={1.5} className="text-amber-400" />
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Visibility &amp; Secret Unlisted Share
                    </h2>
                    <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                      Share privately via an unguessable token, rotate anytime, or revoke to Private
                    </p>
                  </div>
                </div>

                <UnlistedShareTab
                  record={record}
                  isLight={isLight}
                  onRecordUpdated={(updated) => onRecordUpdated(record.id, updated)}
                  onNavigatePreview={onNavigateSharedPreview}
                />
              </section>
            </div>

            {/* Right Column: Public Store Listing & Media Studio */}
            <section aria-label="Public Store Listing Studio" className={`${cardCls} lg:col-span-7`}>
              <div className="mb-5 flex items-center gap-2.5">
                <Store
                  size={16}
                  strokeWidth={1.5}
                  className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
                />
                <div>
                  <h2 className="text-base font-semibold tracking-tight">
                    Public Store Listing &amp; Media Studio
                  </h2>
                  <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                    Generate a custom 512x512 vector icon, add screenshots, and publish directly to
                    /store/{record.storeSlug || record.slug}
                  </p>
                </div>
              </div>

              <PublishStoreFormTab
                record={record}
                session={session}
                isLight={isLight}
                cfg={cfg}
                onRecordUpdated={(updated) => onRecordUpdated(record.id, updated)}
                onRequireAuthForPublish={() => onRequireAuthForPublish(record)}
                onOpenInStore={onOpenStoreProduct}
              />
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
