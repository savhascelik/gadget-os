import React, { useMemo, useState } from 'react';
import { LogOut, ShieldCheck, User, UserCheck, X } from 'lucide-react';
import { logoutAccount } from '../api/authMeClient';
import {
  hasCarbonAccess,
  type DesktopGadgetRecord,
  type SessionState,
} from '../api/backendClient';
import type { OsThemeMode } from '../config/env';
import {
  isStarterDefaultGadget,
  resolveGadgetOwnershipMeta,
  resolveGadgetVisibilityMeta,
} from './gadgetOwnershipMeta';
import { UserAppPortfolioCard } from './UserAppPortfolioCard';

export type UserAppsFilterTab = 'all' | 'mine' | 'public_store' | 'unlisted' | 'private';

export interface UserAppsModalProps {
  open: boolean;
  onClose: () => void;
  theme: OsThemeMode;
  session: SessionState | null;
  gadgets: DesktopGadgetRecord[];
  onOpenInStudio: (gadgetId: string) => void;
  onManageShare: (gadgetId: string) => void;
  onOpenStoreProduct: (storeSlug: string) => void;
  onOpenPwa: (slug: string) => void;
  onSwitchAccountPage: () => void;
  onSessionChange: (next: SessionState) => void;
}

export const UserAppsModal: React.FC<UserAppsModalProps> = ({
  open,
  onClose,
  theme,
  session,
  gadgets,
  onOpenInStudio,
  onManageShare,
  onOpenStoreProduct,
  onOpenPwa,
  onSwitchAccountPage,
  onSessionChange,
}) => {
  const isLight = theme === 'light';
  const [filter, setFilter] = useState<UserAppsFilterTab>('all');
  const [signingOut, setSigningOut] = useState(false);

  const userId = session?.user.id ?? null;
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

  if (!open || !session) return null;

  const counts = {
    all: enriched.length,
    mine: enriched.filter((x) => x.ownership.kind === 'mine').length,
    publicStore: enriched.filter((x) => x.vis.kind === 'public_store').length,
    unlisted: enriched.filter((x) => x.vis.kind === 'unlisted').length,
    privateOnly: enriched.filter((x) => !x.isStarter && x.vis.kind === 'private').length,
    starterOrStore: enriched.filter((x) => x.ownership.kind !== 'mine').length,
  };

  const filteredItems = enriched.filter((item) => {
    if (filter === 'mine') return item.ownership.kind === 'mine';
    if (filter === 'public_store') return item.vis.kind === 'public_store';
    if (filter === 'unlisted') return item.vis.kind === 'unlisted';
    if (filter === 'private') return !item.isStarter && item.vis.kind === 'private';
    return true;
  });

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const guest = await logoutAccount();
      onSessionChange(guest);
      onClose();
    } finally {
      setSigningOut(false);
    }
  };

  const statCardCls = isLight
    ? 'rounded-xl border border-slate-900/[0.08] bg-slate-50/90 p-3'
    : 'rounded-xl border border-white/[0.07] bg-[#171A22] p-3';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="My Workspace & Applications"
      data-testid="user-workspace-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        className={`flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          isLight
            ? 'border-slate-900/[0.12] bg-white text-[#0F172A]'
            : 'border-white/[0.12] bg-[#12141A] text-zinc-100'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
            isLight ? 'border-slate-900/[0.08]' : 'border-white/[0.08]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                isVip
                  ? isLight
                    ? 'border-amber-600/35 bg-amber-50 text-[#D97706]'
                    : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                  : isLight
                    ? 'border-emerald-600/30 bg-emerald-50 text-[#059669]'
                    : 'border-emerald-500/30 bg-emerald-500/14 text-emerald-300'
              }`}
            >
              {isVip ? <ShieldCheck size={18} strokeWidth={1.6} /> : <User size={18} strokeWidth={1.6} />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-sm font-semibold tracking-tight">{session.user.displayName}</h2>
                {session.user.username && (
                  <span className="font-mono text-xs text-emerald-400">@{session.user.username}</span>
                )}
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                    isLight
                      ? 'border-slate-900/10 bg-slate-100 text-[#475569]'
                      : 'border-white/10 bg-[#171A22] text-zinc-300'
                  }`}
                >
                  {session.user.role}
                </span>
              </div>
              <p className={`mt-0.5 font-mono text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Wallet: {(session.wallet?.totalBalance ?? 0).toFixed(1)} cr · Compiles Left Today:{' '}
                {session.quota.compilesRemaining}/{session.quota.dailyCompileLimit}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchAccountPage();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                isLight
                  ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                  : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.09]'
              }`}
            >
              <UserCheck size={12.5} strokeWidth={1.5} />
              <span>Account</span>
            </button>
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                isLight
                  ? 'border-slate-900/12 bg-slate-50 text-[#475569] hover:text-red-700'
                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:text-red-300'
              }`}
            >
              <LogOut size={12.5} strokeWidth={1.5} />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              aria-label="Close workspace modal"
              onClick={onClose}
              className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                isLight
                  ? 'border-slate-900/12 text-[#475569] hover:bg-slate-100'
                  : 'border-white/10 text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
              }`}
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 px-5 pt-4 sm:grid-cols-4">
          <div className={statCardCls}>
            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">My Apps</span>
            <div data-testid="user-apps-count-mine" className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
              {counts.mine}
            </div>
          </div>
          <div className={statCardCls}>
            <span className="font-mono text-[10px] uppercase tracking-wider text-sky-400">Public in Store</span>
            <div data-testid="user-apps-count-public" className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
              {counts.publicStore}
            </div>
          </div>
          <div className={statCardCls}>
            <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400">Shared Links</span>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{counts.unlisted}</div>
          </div>
          <div className={statCardCls}>
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Starter / Store</span>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{counts.starterOrStore}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 px-5 pt-3.5 pb-2">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'mine', label: `My Apps (${counts.mine})` },
              { id: 'public_store', label: `Public (${counts.publicStore})` },
              { id: 'unlisted', label: `Shared Link (${counts.unlisted})` },
              { id: 'private', label: `Private (${counts.privateOnly})` },
            ] as Array<{ id: UserAppsFilterTab; label: string }>
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`user-apps-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? isLight
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-emerald-500/45 bg-emerald-500/18 text-emerald-200'
                    : isLight
                      ? 'border-slate-900/12 bg-slate-50 text-[#475569] hover:bg-slate-100'
                      : 'border-white/10 bg-[#171A22] text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-3">
          {filteredItems.length === 0 ? (
            <div
              className={`rounded-xl border border-dashed p-8 text-center text-xs ${
                isLight ? 'border-slate-300 text-slate-500' : 'border-white/10 text-zinc-500'
              }`}
            >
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
                onOpenStudio={() => {
                  onClose();
                  onOpenInStudio(record.id);
                }}
                onManageShare={() => {
                  onClose();
                  onManageShare(record.id);
                }}
                onOpenStoreProduct={(storeSlug) => {
                  onClose();
                  onOpenStoreProduct(storeSlug);
                }}
                onOpenPwa={() => {
                  onClose();
                  onOpenPwa(record.storeSlug || record.slug);
                }}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
