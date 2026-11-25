import React, { useCallback, useEffect, useState } from 'react';
import { Coins, Cpu, Loader2, Plus, ShieldCheck, Zap } from 'lucide-react';
import { fetchCreditsOverview, grantDemoCreditPack } from '../api/creditsAiClient';
import { subscribeWalletUpdates } from '../api/offlineVault';
import type { CreditTransaction, CreditWallet, SessionState } from '../api/types';
import type { OsThemeMode } from '../config/env';

export interface CreditWalletPopoverProps {
  session: SessionState | null;
  theme: OsThemeMode;
  onWalletSync?: (wallet: CreditWallet) => void;
}

function formatCreditBalance(val: number): string {
  if (val >= 1000) return val.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return val.toFixed(1);
}

export const CreditWalletPopover: React.FC<CreditWalletPopoverProps> = ({
  session,
  theme,
  onWalletSync,
}) => {
  const isLight = theme === 'light';
  const [open, setOpen] = useState(false);
  const [wallet, setWallet] = useState<CreditWallet | null>(session?.wallet ?? null);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [toppingUp, setToppingUp] = useState(false);

  useEffect(() => {
    if (session?.wallet) setWallet(session.wallet);
  }, [session?.wallet]);

  useEffect(() => {
    return subscribeWalletUpdates((nextWallet) => {
      setWallet(nextWallet);
      onWalletSync?.(nextWallet);
    });
  }, [onWalletSync]);

  const refreshOverview = useCallback(async () => {
    const overview = await fetchCreditsOverview();
    setWallet(overview.wallet);
    setTransactions(overview.transactions);
  }, []);

  useEffect(() => {
    if (open) {
      void refreshOverview();
    }
  }, [open, refreshOverview]);

  const handleTopUp = async () => {
    setToppingUp(true);
    try {
      await grantDemoCreditPack('purchased', 100);
      await refreshOverview();
    } finally {
      setToppingUp(false);
    }
  };

  const total = wallet?.totalBalance ?? session?.wallet?.totalBalance ?? 25;
  const bonus = wallet?.bonusCredits ?? session?.wallet?.bonusCredits ?? total;
  const purchased = wallet?.purchasedCredits ?? session?.wallet?.purchasedCredits ?? 0;
  const isJudge = session?.user.role === 'judge';
  const canCarbon = Boolean(session?.permissions?.can_use_carbon_models || isJudge);

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="menubar-credits-pill"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 font-mono text-[11px] font-medium transition ${
          isJudge
            ? isLight
              ? 'border-amber-600/40 bg-amber-500/12 text-[#92400E] hover:bg-amber-500/20'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            : isLight
              ? 'border-emerald-600/35 bg-emerald-600/10 text-[#065F46] hover:bg-emerald-600/18'
              : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
        }`}
      >
        <Coins size={11.5} strokeWidth={1.5} />
        <span>
          {formatCreditBalance(total)} cr{isJudge ? ' · VIP' : ''}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Credit Wallet & Token Ledger"
          data-testid="credit-wallet-popover"
          className={`absolute right-0 top-8 z-50 w-88 rounded-xl border p-3.5 text-xs shadow-2xl backdrop-blur-2xl ${
            isLight
              ? 'border-slate-900/[0.12] bg-white/98 text-[#0F172A]'
              : 'border-white/[0.12] bg-[#12141A]/98 text-zinc-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold">Dual-Bucket Credit Wallet</h3>
              <p className={`text-[10.5px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Bonus credits drain first · Local Nano is always 0.00 cr
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`rounded border px-1.5 py-0.5 text-[10.5px] ${
                isLight
                  ? 'border-slate-900/12 text-[#475569]'
                  : 'border-white/10 text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Close
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                isLight
                  ? 'border-slate-900/10 bg-slate-100 text-[#0F172A]'
                  : 'border-white/10 bg-[#171A22] text-zinc-200'
              }`}
            >
              Role: {session?.user.role ?? 'guest'}
            </span>
            {canCarbon && (
              <span
                data-testid="wallet-carbon-unlocked-badge"
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                  isLight
                    ? 'border-amber-600/35 bg-amber-50 text-[#92400E]'
                    : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                }`}
              >
                <ShieldCheck size={10} strokeWidth={1.5} />
                <span>Carbon Tier Unlocked</span>
              </span>
            )}
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div
              className={`rounded-lg border p-2.5 ${
                isLight ? 'border-slate-900/[0.08] bg-slate-50' : 'border-white/[0.07] bg-[#171A22]'
              }`}
            >
              <span className="block font-mono text-[10px] text-emerald-400">
                Bonus Credits (1st)
              </span>
              <span
                data-testid="wallet-bonus-credits"
                className="mt-0.5 block font-mono text-sm font-semibold tabular-nums"
              >
                {bonus.toFixed(1)} cr
              </span>
            </div>
            <div
              className={`rounded-lg border p-2.5 ${
                isLight ? 'border-slate-900/[0.08] bg-slate-50' : 'border-white/[0.07] bg-[#171A22]'
              }`}
            >
              <span className="block font-mono text-[10px] text-sky-400">
                Purchased Credits (2nd)
              </span>
              <span
                data-testid="wallet-purchased-credits"
                className="mt-0.5 block font-mono text-sm font-semibold tabular-nums"
              >
                {purchased.toFixed(1)} cr
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={toppingUp}
            data-testid="wallet-topup-demo-btn"
            onClick={handleTopUp}
            className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11.5px] font-medium transition disabled:opacity-50 ${
              isLight
                ? 'border-sky-600/40 bg-sky-50 text-sky-800 hover:bg-sky-100'
                : 'border-sky-400/35 bg-sky-400/12 text-sky-200 hover:bg-sky-400/20'
            }`}
          >
            {toppingUp ? (
              <Loader2 size={12} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <Plus size={12} strokeWidth={1.5} />
            )}
            <span>+ Top Up Demo Pack (+100 Purchased Credits)</span>
          </button>

          <div className="mt-3">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              Recent Token Activity
            </span>
            <div className="mt-1.5 max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
              {transactions.length === 0 ? (
                <div
                  className={`flex items-center gap-1.5 rounded-md border p-2 text-[11px] ${
                    isLight
                      ? 'border-emerald-600/20 bg-emerald-50 text-[#065F46]'
                      : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  <Cpu size={12} strokeWidth={1.5} />
                  <span>0.00 cr · Local Nano Free runtime active</span>
                </div>
              ) : (
                transactions.slice(0, 8).map((tx) => {
                  const isFree = tx.kind === 'on_device_free';
                  const isSpend = tx.kind === 'ai_spend';
                  return (
                    <div
                      key={tx.id}
                      className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-[11px] ${
                        isLight
                          ? 'border-slate-900/[0.07] bg-slate-50'
                          : 'border-white/[0.06] bg-[#0D0F14]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isFree ? (
                          <Cpu size={11} strokeWidth={1.5} className="shrink-0 text-emerald-400" />
                        ) : (
                          <Zap
                            size={11}
                            strokeWidth={1.5}
                            className={`shrink-0 ${isSpend ? 'text-amber-400' : 'text-sky-400'}`}
                          />
                        )}
                        <span className="truncate">
                          {isFree ? 'Local Nano Free' : tx.description}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[10.5px] tabular-nums ${
                          isFree
                            ? 'text-emerald-400'
                            : isSpend
                              ? 'text-amber-300'
                              : 'text-sky-300'
                        }`}
                      >
                        {isFree
                          ? '0.00 cr'
                          : `${tx.amount > 0 ? '+' : ''}${tx.amount.toFixed(2)} cr`}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
