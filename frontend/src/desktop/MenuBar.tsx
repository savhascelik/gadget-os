import React, { useState } from 'react';
import {
  Layers,
  LogIn,
  Moon,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import {
  hasCarbonAccess,
  isAuthenticatedSession,
  type CommunityMetrics,
  type CreditWallet,
  type SessionState,
} from '../api/backendClient';
import { CreditWalletPopover } from '../auth/CreditWalletPopover';
import { isFirebaseConfigured, type FrontendEnv, type OsThemeMode } from '../config/env';
import { useNetworkOnlineStatus } from '../config/useNetworkOnlineStatus';
import type { UiDictionary } from '../i18n/en';
import type { ToolRegistry } from '../runtime';
import {
  NanoFlagsGuideModal,
  useGlobalNanoGuideListener,
} from './menubar/NanoFlagsGuideModal';
import { NanoStatusButton } from './menubar/NanoStatusButton';
import { OsToolsPopover } from './menubar/OsToolsPopover';

export type NanoStatusKind = 'ready' | 'downloadable' | 'warming' | 'fallback' | 'unconfigured';

export interface MenuBarProps {
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  warmupPercent: number;
  onTriggerWarmup: () => void;
  metrics: CommunityMetrics;
  toolRegistry: ToolRegistry;
  session: SessionState | null;
  onOpenSettings: () => void;
  onOpenStore?: () => void;
  onOpenAuth?: () => void;
  onWalletSync?: (wallet: CreditWallet) => void;
}

export const MenuBar: React.FC<MenuBarProps> = ({
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  warmupPercent,
  onTriggerWarmup,
  metrics,
  toolRegistry,
  session,
  onOpenSettings,
  onOpenStore,
  onOpenAuth,
  onWalletSync,
}) => {
  const isLight = theme === 'light';
  const isOnline = useNetworkOnlineStatus();
  const [nanoGuideOpen, setNanoGuideOpen] = useState(false);
  useGlobalNanoGuideListener(() => setNanoGuideOpen(true));
  const usdFormatted = metrics.estimatedUsdSaved.toFixed(2);
  const firebaseReady = isFirebaseConfigured(cfg);
  const isGuest = !isAuthenticatedSession(session);
  const isVip = hasCarbonAccess(session);

  const sessionLabel = session?.user.username
    ? `@${session.user.username}`
    : isVip
      ? dict.menuBar.judgeSession
      : !isGuest
        ? dict.menuBar.claimedSession
        : dict.menuBar.guestSession;

  return (
    <header
      className={`relative z-40 flex h-9 shrink-0 select-none items-center justify-between border-b px-3.5 backdrop-blur-xl transition-colors ${
        isLight
          ? 'border-slate-900/[0.09] bg-white/90 text-[#0F172A]'
          : 'border-white/[0.08] bg-[#12141A]/90 text-zinc-100'
      }`}
    >
      {/* Left: Brand + Nano Readiness + Store */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-5 w-5 items-center justify-center rounded border ${
              isLight
                ? 'border-slate-900/10 bg-slate-100 text-[#059669]'
                : 'border-white/10 bg-[#171A22] text-emerald-400'
            }`}
          >
            <Layers size={12} strokeWidth={1.5} />
          </span>
          <span
            data-testid="menubar-brand-name"
            className={`text-xs font-semibold tracking-[-0.015em] ${
              isLight ? 'text-[#0F172A]' : 'text-zinc-100'
            }`}
          >
            {dict.brand.name}
          </span>
        </div>

        <span className={`h-3.5 w-px ${isLight ? 'bg-slate-900/10' : 'bg-white/[0.08]'}`} />

        <NanoStatusButton
          nanoStatus={nanoStatus}
          warmupPercent={warmupPercent}
          firebaseReady={firebaseReady}
          isLight={isLight}
          dict={dict}
          onTriggerWarmup={onTriggerWarmup}
          onOpenSettings={onOpenSettings}
        />

        {!isOnline && (
          <span
            data-testid="offline-mode-proof-badge"
            className={`inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10.5px] font-semibold ${
              isLight
                ? 'border-emerald-600/45 bg-emerald-500/15 text-[#065F46]'
                : 'border-emerald-400/45 bg-emerald-500/18 text-emerald-200'
            }`}
          >
            <WifiOff size={11.5} strokeWidth={1.6} />
            <span>OFFLINE MODE · Local Nano Active ($0.00)</span>
          </span>
        )}

        {onOpenStore && (
          <button
            type="button"
            data-testid="menubar-store-btn"
            onClick={onOpenStore}
            className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11.5px] font-medium transition ${
              isLight
                ? 'border-emerald-600/35 bg-emerald-600/10 text-[#065F46] hover:bg-emerald-600/20'
                : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22'
            }`}
          >
            <Store size={12} strokeWidth={1.5} />
            <span>Store</span>
          </button>
        )}
      </div>

      {/* Right: Telemetry Ledger + Credit Wallet + OS Tools + Theme + Auth + Settings */}
      <div className="flex items-center gap-1.5">
        <div
          data-testid="menubar-telemetry-pill"
          className={`hidden items-center rounded-md border px-2 py-0.5 font-mono text-[10.5px] xl:flex ${
            isLight
              ? 'border-slate-900/[0.09] bg-slate-50 text-[#475569]'
              : 'border-white/[0.07] bg-[#0D0F14] text-zinc-300'
          }`}
        >
          {dict.menuBar.ledgerSummary(metrics.cloudCompiles, metrics.onDeviceRuns, usdFormatted)}
        </div>

        {!isGuest && (
          <CreditWalletPopover session={session} theme={theme} onWalletSync={onWalletSync} />
        )}

        <OsToolsPopover toolRegistry={toolRegistry} isLight={isLight} />

        <button
          type="button"
          data-testid="theme-toggle-btn"
          aria-label={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
          title={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
          onClick={onToggleTheme}
          className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition ${
            isLight
              ? 'border-slate-900/12 bg-slate-900/[0.03] text-[#475569] hover:bg-slate-900/[0.08] hover:text-[#0F172A]'
              : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08] hover:text-zinc-100'
          }`}
        >
          {isLight ? <Moon size={12.5} strokeWidth={1.5} /> : <Sun size={12.5} strokeWidth={1.5} />}
        </button>

        {onOpenAuth && (
          <button
            type="button"
            data-testid="menubar-auth-btn"
            onClick={onOpenAuth}
            className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11.5px] font-medium transition ${
              isLight
                ? 'border-slate-900/12 bg-slate-900/[0.03] text-[#0F172A] hover:bg-slate-900/[0.08]'
                : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]'
            }`}
          >
            {isVip ? (
              <ShieldCheck
                size={12}
                strokeWidth={1.5}
                className={isLight ? 'text-[#D97706]' : 'text-amber-400'}
              />
            ) : isGuest ? (
              <LogIn size={12} strokeWidth={1.5} className="text-emerald-400" />
            ) : (
              <User size={12} strokeWidth={1.5} className="text-emerald-400" />
            )}
            <span className="hidden sm:inline">{isGuest ? 'Sign In' : sessionLabel}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="menubar-settings-btn"
          aria-label="Workspace Settings"
          onClick={onOpenSettings}
          className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11.5px] transition ${
            isLight
              ? 'border-slate-900/12 bg-slate-900/[0.03] text-[#0F172A] hover:bg-slate-900/[0.08]'
              : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]'
          }`}
        >
          <Settings
            size={12}
            strokeWidth={1.5}
            className={isLight ? 'text-[#475569]' : 'text-zinc-400'}
          />
          <span className="hidden md:inline">Settings</span>
        </button>
      </div>
      <NanoFlagsGuideModal
        open={nanoGuideOpen}
        onClose={() => setNanoGuideOpen(false)}
        theme={theme}
        isGuest={isGuest}
        onOpenAuth={onOpenAuth}
        onTriggerWarmup={onTriggerWarmup}
      />
    </header>
  );
};
