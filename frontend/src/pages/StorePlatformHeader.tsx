import React, { useState } from 'react';
import {
  Cpu,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  Moon,
  Search,
  ShieldCheck,
  Store,
  Sun,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { dispatchOpenNanoFlagsGuide } from '../ai/firebaseClient';
import { logoutAccount } from '../api/authMeClient';
import {
  hasCarbonAccess,
  isAuthenticatedSession,
  type CreditWallet,
  type SessionState,
} from '../api/types';
import { CreditWalletPopover } from '../auth/CreditWalletPopover';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import { useNetworkOnlineStatus } from '../config/useNetworkOnlineStatus';
import type { NanoStatusKind } from '../desktop/MenuBar';
import {
  NanoFlagsGuideModal,
  useGlobalNanoGuideListener,
} from '../desktop/menubar/NanoFlagsGuideModal';
import type { UiDictionary } from '../i18n/en';

export type PlatformHeaderSection = 'store' | 'studio' | 'publish' | 'auth';

export interface StorePlatformHeaderProps {
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  session: SessionState | null;
  activeSection: PlatformHeaderSection;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  onNavigateStore: () => void;
  onNavigateStudio: () => void;
  onNavigateAuth: (tab?: 'signin' | 'signup') => void;
  onSessionChange: (next: SessionState) => void;
  onWalletSync?: (wallet: CreditWallet) => void;
}

export const StorePlatformHeader: React.FC<StorePlatformHeaderProps> = ({
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  session,
  activeSection,
  searchValue,
  onSearchChange,
  onNavigateStore,
  onNavigateStudio,
  onNavigateAuth,
  onSessionChange,
  onWalletSync,
}) => {
  const isLight = theme === 'light';
  const isOnline = useNetworkOnlineStatus();
  const [signingOut, setSigningOut] = useState(false);
  const [nanoGuideOpen, setNanoGuideOpen] = useState(false);
  useGlobalNanoGuideListener(() => setNanoGuideOpen(true));
  const isGuest = !isAuthenticatedSession(session);
  const isVip = hasCarbonAccess(session);
  const isLocalReady = nanoStatus === 'ready' || nanoStatus === 'downloadable';

  const accountLabel = session?.user.username
    ? `@${session.user.username}`
    : isVip
      ? dict.menuBar.judgeSession
      : session?.user.displayName || 'Account';

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      onSessionChange(await logoutAccount());
    } finally {
      setSigningOut(false);
    }
  };

  const pillBtnCls = isLight
    ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
    : 'border-white/10 bg-[#12141A] text-zinc-100 hover:bg-white/[0.08]';

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-xl transition-colors ${
        isLight
          ? 'border-slate-900/[0.09] bg-white/92 text-[#0F172A]'
          : 'border-white/[0.08] bg-[#0B0D11]/90 text-zinc-100'
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
        <div className="flex items-center gap-2.5 sm:gap-4">
          <button
            type="button"
            data-testid="platform-brand-btn"
            onClick={onNavigateStore}
            className="flex items-center gap-2 text-left transition hover:opacity-90"
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                isLight
                  ? 'border-slate-900/10 bg-slate-100 text-[#059669]'
                  : 'border-white/10 bg-[#12141A] text-emerald-400'
              }`}
            >
              <Layers size={14} strokeWidth={1.5} />
            </span>
            <span className="text-sm font-semibold tracking-[-0.015em]">{cfg.appName}</span>
          </button>

          <nav
            aria-label="Platform Navigation"
            className={`flex items-center rounded-lg border p-0.5 text-xs ${
              isLight ? 'border-slate-900/[0.09] bg-slate-100/90' : 'border-white/[0.08] bg-[#12141A]'
            }`}
          >
            <button
              type="button"
              data-testid="platform-nav-store"
              onClick={onNavigateStore}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                activeSection === 'store'
                  ? isLight
                    ? 'bg-white text-[#065F46] shadow-xs'
                    : 'bg-emerald-500/16 text-emerald-200'
                  : isLight
                    ? 'text-[#475569] hover:text-[#0F172A]'
                    : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Store size={13} strokeWidth={1.5} />
              <span>App Store</span>
            </button>
            <button
              type="button"
              data-testid="platform-nav-studio"
              onClick={onNavigateStudio}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                activeSection === 'studio' || activeSection === 'publish'
                  ? isLight
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'bg-white/[0.08] text-zinc-100'
                  : isLight
                    ? 'text-[#475569] hover:text-[#0F172A]'
                    : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <LayoutGrid size={13} strokeWidth={1.5} />
              <span>Build Studio</span>
            </button>
          </nav>
        </div>

        {onSearchChange !== undefined && (
          <div className="order-3 w-full md:order-2 md:max-w-md md:flex-1">
            <div className="relative">
              <Search
                size={14}
                strokeWidth={1.5}
                className={`pointer-events-none absolute left-3 top-2.5 ${isLight ? 'text-slate-400' : 'text-zinc-400'}`}
              />
              <input
                type="search"
                aria-label="Search Gadget Store"
                data-testid="store-search-input"
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search apps, OCR, finance, legal, developer tools..."
                className={`w-full rounded-lg border py-1.5 pl-9 pr-8 text-xs transition focus:outline-none ${
                  isLight
                    ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50 focus:bg-white'
                    : 'border-white/[0.09] bg-[#12141A] text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/45'
                }`}
              />
              {searchValue && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2 top-2 rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                >
                  <X size={12} strokeWidth={1.5} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="order-2 flex items-center gap-2 md:order-3">
          {!isOnline && (
            <span
              data-testid="offline-mode-proof-badge"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold ${
                isLight
                  ? 'border-emerald-600/45 bg-emerald-500/15 text-[#065F46]'
                  : 'border-emerald-400/45 bg-emerald-500/18 text-emerald-200'
              }`}
            >
              <WifiOff size={12} strokeWidth={1.6} />
              <span>OFFLINE MODE · Local Nano Active ($0.00)</span>
            </span>
          )}

          <button
            type="button"
            data-testid="platform-nano-badge"
            onClick={isLocalReady ? undefined : dispatchOpenNanoFlagsGuide}
            title={
              isLocalReady
                ? 'Chrome Built-in Gemini Nano Ready ($0.00)'
                : 'Local Gemini Nano is disabled. Click for 3-step chrome://flags setup ($0.00 local mode).'
            }
            className={`hidden items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] lg:inline-flex ${
              isLocalReady
                ? isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                : isLight
                  ? 'cursor-pointer border-amber-600/35 bg-amber-50 text-[#92400E] hover:bg-amber-100'
                  : 'cursor-pointer border-amber-500/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
            }`}
          >
            <Cpu size={12} strokeWidth={1.5} />
            <span>{isLocalReady ? 'On-Device $0.00' : 'Local Nano Off · Enable $0 Local'}</span>
          </button>

          {!isGuest && (
            <CreditWalletPopover session={session} theme={theme} onWalletSync={onWalletSync} />
          )}

          <button
            type="button"
            data-testid="theme-toggle-btn"
            aria-label={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            title={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            onClick={onToggleTheme}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${pillBtnCls}`}
          >
            {isLight ? <Moon size={13} strokeWidth={1.5} /> : <Sun size={13} strokeWidth={1.5} />}
          </button>

          <button
            type="button"
            data-testid="platform-auth-btn"
            onClick={() => onNavigateAuth('signin')}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${pillBtnCls}`}
          >
            {isVip ? (
              <ShieldCheck size={12.5} strokeWidth={1.5} className="text-amber-400" />
            ) : isGuest ? (
              <LogIn size={12.5} strokeWidth={1.5} className="text-emerald-400" />
            ) : (
              <User size={12.5} strokeWidth={1.5} className="text-emerald-400" />
            )}
            <span>{isGuest ? 'Sign In' : accountLabel}</span>
          </button>

          {!isGuest && (
            <button
              type="button"
              disabled={signingOut}
              data-testid="platform-signout-btn"
              aria-label="Sign Out"
              onClick={handleSignOut}
              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition disabled:opacity-50 ${pillBtnCls}`}
            >
              <LogOut size={12} strokeWidth={1.5} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          )}
        </div>
      </div>
      <NanoFlagsGuideModal
        open={nanoGuideOpen}
        onClose={() => setNanoGuideOpen(false)}
        theme={theme}
        isGuest={isGuest}
        onOpenAuth={() => onNavigateAuth('signup')}
      />
    </header>
  );
};
