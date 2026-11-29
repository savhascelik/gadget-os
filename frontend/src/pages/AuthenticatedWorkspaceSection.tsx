import React, { useMemo, useState } from 'react';
import { ArrowRight, Coins, LayoutGrid, LogOut, Search, ShieldCheck, Store, User } from 'lucide-react';
import { hasCarbonAccess, type DesktopGadgetRecord, type SessionState } from '../api/backendClient';
import type { OsThemeMode } from '../config/env';
import {
  isStarterDefaultGadget,
  resolveGadgetOwnershipMeta,
  resolveGadgetVisibilityMeta,
} from '../desktop/gadgetOwnershipMeta';
import { UserAppPortfolioCard } from '../desktop/UserAppPortfolioCard';

export type AccountAppFilter = 'all' | 'mine' | 'public_store' | 'unlisted' | 'private' | 'starter_store';

export interface AuthenticatedWorkspaceSectionProps {
  session: SessionState;
  gadgets: DesktopGadgetRecord[];
  theme: OsThemeMode;
  returnTo?: string;
  busyLogout: boolean;
  onSignOut: () => void;
  onNavigateStudio: () => void;
  onNavigateStore: () => void;
  onContinueReturnTo: () => void;
  onOpenInStudio: (gadgetId: string) => void;
  onOpenBrainIde?: (slug: string) => void;
  onManageShare: (gadgetId: string) => void;
  onOpenStoreProduct: (storeSlug: string) => void;
  onOpenPwa: (slug: string) => void;
}

export const AuthenticatedWorkspaceSection: React.FC<AuthenticatedWorkspaceSectionProps> = ({
  session,
  gadgets,
  theme,
  returnTo,
  busyLogout,
  onSignOut,
  onNavigateStudio,
  onNavigateStore,
  onContinueReturnTo,
  onOpenInStudio,
  onOpenBrainIde,
  onManageShare,
  onOpenStoreProduct,
  onOpenPwa,
}) => {
  const isLight = theme === 'light';
  const [filter, setFilter] = useState<AccountAppFilter>('all');
  const [query, setQuery] = useState('');

  const userId = session.user.id;
  const isVip = hasCarbonAccess(session);

  const enriched = useMemo(
    () =>
      gadgets.map((record) => ({
        record,
        ownership: resolveGadgetOwnershipMeta(record, userId),
        vis: resolveGadgetVisibilityMeta(record),
        isStarter: isStarterDefaultGadget(record),
      })),
    [gadgets, userId]
  );

  const counts = {
    all: enriched.length,
    mine: enriched.filter((x) => x.ownership.kind === 'mine').length,
    publicStore: enriched.filter((x) => x.vis.kind === 'public_store').length,
    unlisted: enriched.filter((x) => x.vis.kind === 'unlisted').length,
    privateOnly: enriched.filter((x) => !x.isStarter && x.vis.kind === 'private').length,
    starterOrStore: enriched.filter((x) => x.ownership.kind !== 'mine').length,
  };

  const trimmedQuery = query.trim().toLowerCase();
  const filteredItems = enriched.filter((item) => {
    if (filter === 'mine' && item.ownership.kind !== 'mine') return false;
    if (filter === 'public_store' && item.vis.kind !== 'public_store') return false;
    if (filter === 'unlisted' && item.vis.kind !== 'unlisted') return false;
    if (filter === 'private' && (item.isStarter || item.vis.kind !== 'private')) return false;
    if (filter === 'starter_store' && item.ownership.kind === 'mine') return false;
    if (!trimmedQuery) return true;
    return (
      item.record.title.toLowerCase().includes(trimmedQuery) ||
      item.record.slug.toLowerCase().includes(trimmedQuery) ||
      (item.record.subtitle ?? '').toLowerCase().includes(trimmedQuery)
    );
  });

  const statCardCls = isLight
    ? 'rounded-2xl border border-slate-900/[0.09] bg-white p-4 shadow-[0_6px_20px_rgba(15,23,42,0.03)]'
    : 'rounded-2xl border border-white/[0.08] bg-[#12141A] p-4';

  const kpiCards = [
    { label: 'My Apps', testId: 'user-apps-count-mine', val: counts.mine, tone: 'text-emerald-400', sub: 'Built or customized by you' },
    { label: 'Public in Store', testId: 'user-apps-count-public', val: counts.publicStore, tone: 'text-sky-400', sub: 'Published to App Store' },
    { label: 'Shared Links', testId: 'user-apps-count-unlisted', val: counts.unlisted, tone: 'text-amber-400', sub: 'Secret /g/s_... unlisted links' },
    { label: 'Starter / From Store', testId: 'user-apps-count-starter', val: counts.starterOrStore, tone: 'text-zinc-400', sub: 'OS built-in & Store installs' },
  ];

  return (
    <main data-testid="account-workspace-view" className="mx-auto max-w-7xl space-y-6 px-6 py-8">
      <section
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 sm:p-6 ${
          isLight ? 'border-slate-900/[0.09] bg-white shadow-[0_12px_32px_rgba(15,23,42,0.04)]' : 'border-white/[0.08] bg-[#12141A]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-4">
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
              isVip
                ? isLight ? 'border-amber-600/35 bg-amber-50 text-[#D97706]' : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                : isLight ? 'border-emerald-600/30 bg-emerald-50 text-[#059669]' : 'border-emerald-500/30 bg-emerald-500/14 text-emerald-300'
            }`}
          >
            {isVip ? <ShieldCheck size={22} strokeWidth={1.6} /> : <User size={22} strokeWidth={1.6} />}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold tracking-tight">{session.user.displayName}</h1>
              {session.user.username && <span className="font-mono text-sm text-emerald-400">@{session.user.username}</span>}
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] uppercase ${
                  isLight ? 'border-slate-900/10 bg-slate-100 text-[#475569]' : 'border-white/10 bg-[#171A22] text-zinc-300'
                }`}
              >
                {session.user.role}
              </span>
            </div>
            <div className={`mt-1 flex flex-wrap items-center gap-3 font-mono text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              {session.user.email && <span>{session.user.email}</span>}
              <span className="inline-flex items-center gap-1">
                <Coins size={12} strokeWidth={1.6} className="text-emerald-400" />
                <span>
                  {(session.wallet?.totalBalance ?? 0).toFixed(1)} cr (Bonus: {(session.wallet?.bonusCredits ?? 0).toFixed(1)} · Purchased:{' '}
                  {(session.wallet?.purchasedCredits ?? 0).toFixed(1)})
                </span>
              </span>
              <span>Compiles Left Today: {session.quota.compilesRemaining}/{session.quota.dailyCompileLimit}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {returnTo && returnTo !== '/' && returnTo !== '/auth' && (
            <button
              type="button"
              onClick={onContinueReturnTo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/16 px-3.5 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <span>Continue</span>
              <ArrowRight size={13} strokeWidth={1.6} />
            </button>
          )}
          <button
            type="button"
            onClick={onNavigateStudio}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
              isLight
                ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46] hover:bg-emerald-100'
                : 'border-emerald-500/35 bg-emerald-500/14 text-emerald-200 hover:bg-emerald-500/24'
            }`}
          >
            <LayoutGrid size={13} strokeWidth={1.5} />
            <span>Open Build Studio</span>
          </button>
          <button
            type="button"
            onClick={onNavigateStore}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
              isLight
                ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                : 'border-white/10 bg-[#171A22] text-zinc-200 hover:bg-white/[0.08]'
            }`}
          >
            <Store size={13} strokeWidth={1.5} />
            <span>Browse Store</span>
          </button>
          <button
            type="button"
            disabled={busyLogout}
            onClick={onSignOut}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition disabled:opacity-50 ${
              isLight ? 'border-slate-900/12 bg-white text-[#475569] hover:text-red-700' : 'border-white/10 bg-[#171A22] text-zinc-300 hover:text-red-300'
            }`}
          >
            <LogOut size={13} strokeWidth={1.5} />
            <span>Sign Out</span>
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-4" aria-label="Workspace Application Counts">
        {kpiCards.map((kpi) => (
          <div key={kpi.testId} className={statCardCls}>
            <span className={`font-mono text-[10.5px] uppercase tracking-wider ${kpi.tone}`}>{kpi.label}</span>
            <div data-testid={kpi.testId} className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {kpi.val}
            </div>
            <p className="mt-0.5 text-[11px] opacity-65">{kpi.sub}</p>
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'mine', label: `My Apps (${counts.mine})` },
                { id: 'public_store', label: `Public (${counts.publicStore})` },
                { id: 'unlisted', label: `Shared Link (${counts.unlisted})` },
                { id: 'private', label: `Private (${counts.privateOnly})` },
                { id: 'starter_store', label: `Starter / Store (${counts.starterOrStore})` },
              ] as Array<{ id: AccountAppFilter; label: string }>
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`user-apps-filter-${tab.id}`}
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? isLight ? 'border-[#0F172A] bg-[#0F172A] text-white' : 'border-emerald-500/45 bg-emerald-500/18 text-emerald-200'
                      : isLight ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100' : 'border-white/10 bg-[#12141A] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={13.5} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-2.5 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter workspace apps..."
              aria-label="Filter workspace apps"
              className={`w-full rounded-xl border py-1.5 pl-9 pr-3 text-xs focus:outline-none ${
                isLight
                  ? 'border-slate-900/12 bg-white text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50'
                  : 'border-white/10 bg-[#12141A] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/45'
              }`}
            />
          </div>
        </div>

        <div className="space-y-3">
          {filteredItems.length === 0 ? (
            <div className={`rounded-2xl border border-dashed p-10 text-center text-xs ${isLight ? 'border-slate-300 text-slate-500' : 'border-white/10 text-zinc-500'}`}>
              No applications match this filter yet.
            </div>
          ) : (
            filteredItems.map(({ record, ownership, vis, isStarter }) => (
              <UserAppPortfolioCard
                key={record.id}
                record={record}
                ownership={ownership}
                vis={vis}
                isStarter={isStarter}
                theme={theme}
                onOpenStudio={() => onOpenInStudio(record.id)}
                onOpenBrainIde={onOpenBrainIde ? () => onOpenBrainIde(record.slug) : undefined}
                onManageShare={() => onManageShare(record.id)}
                onOpenStoreProduct={onOpenStoreProduct}
                onOpenPwa={() => onOpenPwa(record.storeSlug || record.slug)}
              />
            ))
          )}
        </div>
      </section>
    </main>
  );
};
