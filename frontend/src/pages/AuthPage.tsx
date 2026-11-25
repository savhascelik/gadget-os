import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Coins,
  Cpu,
  Layers,
  LogIn,
  LogOut,
  ShieldCheck,
  Store,
  UserPlus,
} from 'lucide-react';
import { logoutAccount } from '../api/authMeClient';
import { isAuthenticatedSession, type CreditWallet, type SessionState } from '../api/types';
import { AuthForms } from '../auth/AuthForms';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { NanoStatusKind } from '../desktop/MenuBar';
import type { AuthRouteTab } from '../desktop/osRouting';
import type { UiDictionary } from '../i18n/en';
import { StorePlatformHeader } from './StorePlatformHeader';

export interface AuthPageProps {
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  session: SessionState | null;
  initialTab?: AuthRouteTab;
  returnTo?: string;
  contextMessage?: string | null;
  onSessionChange: (next: SessionState) => void;
  onWalletSync?: (wallet: CreditWallet) => void;
  onNavigateStore: () => void;
  onNavigateStudio: () => void;
  onAuthComplete: (returnTo?: string) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  session,
  initialTab = 'signin',
  returnTo,
  contextMessage = null,
  onSessionChange,
  onWalletSync,
  onNavigateStore,
  onNavigateStudio,
  onAuthComplete,
}) => {
  const isLight = theme === 'light';
  const [tab, setTab] = useState<AuthRouteTab>(initialTab);
  const [busyLogout, setBusyLogout] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setErrorMsg(null);
  }, [initialTab]);

  const isAuthenticatedUser = isAuthenticatedSession(session);

  const inputCls = isLight
    ? 'w-full rounded-lg border border-slate-900/15 bg-white px-3 py-2 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50 focus:outline-none'
    : 'w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none';

  const handleSignOut = async () => {
    setBusyLogout(true);
    setErrorMsg(null);
    try {
      const guestSession = await logoutAccount();
      onSessionChange(guestSession);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLogout(false);
    }
  };

  const benefitCardCls = isLight
    ? 'rounded-2xl border border-slate-900/[0.09] bg-white p-4'
    : 'rounded-2xl border border-white/[0.08] bg-[#12141A] p-4';

  return (
    <div
      data-testid="auth-page"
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
        activeSection="auth"
        onNavigateStore={onNavigateStore}
        onNavigateStudio={onNavigateStudio}
        onNavigateAuth={(nextTab) => {
          if (nextTab) setTab(nextTab);
        }}
        onSessionChange={onSessionChange}
        onWalletSync={onWalletSync}
      />

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-10 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Architectural Value Proposition */}
        <section className="space-y-6 lg:col-span-7">
          <div className="space-y-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] uppercase tracking-wider ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              <Cpu size={12} strokeWidth={1.5} />
              <span>HYBRID AI CREATOR ACCOUNT</span>
            </span>

            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Build Once with Cloud Master. Run Forever for $0.00 on Local Gemini Nano.
            </h1>

            <p
              className={`max-w-2xl text-sm leading-relaxed ${
                isLight ? 'text-[#475569]' : 'text-zinc-400'
              }`}
            >
              Every application in the {cfg.appName} Store runs locally with zero login wall. Create
              an account to claim compilation credits, publish custom PWAs under your @username, and
              sync your multi-window studio across devices.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className={benefitCardCls}>
              <Coins size={18} strokeWidth={1.5} className="text-emerald-400" />
              <h2 className="mt-3 text-xs font-semibold">50 Starter Bonus Credits</h2>
              <p className={`mt-1 text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Dual-bucket wallet grants 50 starter bonus credits immediately while on-device Nano runs cost 0.00 cr.
              </p>
            </div>
            <div className={benefitCardCls}>
              <Store size={18} strokeWidth={1.5} className="text-sky-400" />
              <h2 className="mt-3 text-xs font-semibold">Publish to Public Gadget Store</h2>
              <p className={`mt-1 text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Generate 512x512 AI vector icons, upload screenshots, and ship installable Hybrid PWAs.
              </p>
            </div>
            <div className={benefitCardCls}>
              <Layers size={18} strokeWidth={1.5} className="text-amber-400" />
              <h2 className="mt-3 text-xs font-semibold">Sync Workspace &amp; Theme Across Devices</h2>
              <p className={`mt-1 text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Keep compiled Gadget versions, window layouts, and Dark/Light preferences synced.
              </p>
            </div>
          </div>
        </section>

        <section
          aria-label="Account Sign In and Registration"
          className={`rounded-2xl border p-6 sm:p-7 lg:col-span-5 ${
            isLight
              ? 'border-slate-900/[0.09] bg-white shadow-[0_16px_42px_rgba(15,23,42,0.06)]'
              : 'border-white/[0.08] bg-[#12141A]'
          }`}
        >
          <h2 className="text-base font-semibold tracking-tight">Workspace Account</h2>
          <p className={`mt-0.5 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
            Sign in or register to manage Store listings and Cloud Architect credits
          </p>

          {contextMessage && (
            <div className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs ${isLight ? 'border-amber-600/30 bg-amber-50 text-[#92400E]' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
              {contextMessage}
            </div>
          )}

          {isAuthenticatedUser && session && (
            <div className={`mt-4 space-y-2.5 rounded-xl border p-3.5 text-xs ${isLight ? 'border-emerald-600/25 bg-emerald-50 text-[#065F46]' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldCheck size={14} strokeWidth={1.5} />
                    <span className="truncate">{session.user.displayName}</span>
                    {session.user.username && <span className="font-mono text-[11px] opacity-80">@{session.user.username}</span>}
                  </div>
                  <p className="mt-0.5 font-mono text-[10.5px] tabular-nums opacity-85">
                    Role: {session.user.role} · Balance: {(session.wallet?.totalBalance ?? 0).toLocaleString('en-US')} cr
                  </p>
                </div>
                <button type="button" disabled={busyLogout} onClick={handleSignOut} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-current/30 px-2.5 py-1 text-[11px] font-medium hover:bg-white/10">
                  <LogOut size={12} strokeWidth={1.5} />
                  <span>Sign Out</span>
                </button>
              </div>
              <button type="button" onClick={() => onAuthComplete(returnTo)} className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2">
                <span>Continue to Destination</span>
                <ArrowRight size={12} strokeWidth={1.5} />
              </button>
            </div>
          )}

          <div
            role="tablist"
            className={`mt-4 grid grid-cols-2 rounded-xl border p-1 text-xs ${
              isLight ? 'border-slate-900/10 bg-slate-100' : 'border-white/[0.08] bg-[#0B0D11]'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signin'}
              onClick={() => {
                setTab('signin');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium transition ${
                tab === 'signin'
                  ? isLight
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'bg-[#1A1E28] text-zinc-100'
                  : isLight
                    ? 'text-[#475569]'
                    : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LogIn size={13} strokeWidth={1.5} />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signup'}
              onClick={() => {
                setTab('signup');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-medium transition ${
                tab === 'signup'
                  ? isLight
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'bg-[#1A1E28] text-zinc-100'
                  : isLight
                    ? 'text-[#475569]'
                    : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <UserPlus size={13} strokeWidth={1.5} />
              <span>Create Account</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className={`mt-3.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                isLight
                  ? 'border-red-500/35 bg-red-50 text-red-800'
                  : 'border-red-500/35 bg-red-500/12 text-red-200'
              }`}
            >
              {errorMsg}
            </div>
          )}

          <AuthForms
            tab={tab}
            isLight={isLight}
            inputCls={inputCls}
            onSuccess={(next) => {
              onSessionChange(next);
              onAuthComplete(returnTo);
            }}
            onError={setErrorMsg}
          />
        </section>
      </main>
    </div>
  );
};
