import React from 'react';
import { Check, Cpu, Download, Inbox, Layers, Moon, PlusSquare, Radio, Share, Smartphone, Sun, WifiOff, X } from 'lucide-react';
import { dispatchOpenNanoFlagsGuide } from '../ai/firebaseClient';
import type { DesktopGadgetRecord } from '../api/backendClient';
import type { OsThemeMode } from '../config/env';
import { useNetworkOnlineStatus } from '../config/useNetworkOnlineStatus';
import { GadgetIcon } from '../desktop/GadgetIcon';
import type { UiDictionary } from '../i18n/en';
import type { PwaInstallState } from './usePwaInstallPrompt';

export interface StandalonePwaHeaderProps {
  record: DesktopGadgetRecord;
  theme: OsThemeMode;
  dict: UiDictionary;
  localNanoReady: boolean;
  hybridBadgeLabel: string;
  pwaInstall: PwaInstallState;
  inboxOpen?: boolean;
  inboxUnreadCount?: number;
  onToggleInbox?: () => void;
  onToggleTheme: () => void;
  onOpenStudio: () => void;
}

export const StandalonePwaHeader: React.FC<StandalonePwaHeaderProps> = ({
  record,
  theme,
  dict,
  localNanoReady,
  hybridBadgeLabel,
  pwaInstall,
  inboxOpen = false,
  inboxUnreadCount = 0,
  onToggleInbox,
  onToggleTheme,
  onOpenStudio,
}) => {
  const isLight = theme === 'light';
  const isOnline = useNetworkOnlineStatus();

  return (
    <>
      <header
        className={`os-pwa-wco-header relative z-30 flex shrink-0 select-none items-center justify-between gap-2 border-b ${
          isLight ? 'border-slate-900/[0.09] bg-slate-50/95' : 'border-white/[0.08] bg-[#12141A]/95'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
              isLight
                ? 'border-slate-900/10 bg-white text-[#059669]'
                : 'border-emerald-500/30 bg-[#171A22] text-emerald-300'
            }`}
          >
            <GadgetIcon name={record.iconName} size={14} strokeWidth={1.5} />
          </span>
          <h1 className="truncate text-xs font-semibold tracking-tight">{record.title}</h1>
          <span
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
              isLight
                ? 'border-slate-900/10 bg-white text-[#475569]'
                : 'border-white/10 bg-white/[0.04] text-zinc-400'
            }`}
          >
            v{record.version}
          </span>
          <span
            className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] md:inline-flex ${
              isLight
                ? 'border-slate-900/10 bg-white text-[#475569]'
                : 'border-white/10 bg-white/[0.03] text-zinc-400'
            }`}
          >
            <Radio size={10} strokeWidth={1.5} className="text-emerald-400" />
            <span>Mesh Sync</span>
          </span>
        </div>

        <div className="relative flex shrink-0 items-center gap-1.5">
          {!isOnline && (
            <span
              data-testid="offline-mode-proof-badge"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                isLight
                  ? 'border-emerald-600/45 bg-emerald-500/15 text-[#065F46]'
                  : 'border-emerald-400/45 bg-emerald-500/18 text-emerald-200'
              }`}
            >
              <WifiOff size={11} strokeWidth={1.6} />
              <span>OFFLINE MODE · Local Nano Active ($0.00)</span>
            </span>
          )}

          <button
            type="button"
            data-testid="pwa-hybrid-status-pill"
            onClick={localNanoReady ? undefined : dispatchOpenNanoFlagsGuide}
            title={hybridBadgeLabel}
            className={`inline-flex max-w-[148px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] sm:max-w-none ${
              localNanoReady
                ? isLight
                  ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                  : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                : isLight
                  ? 'cursor-pointer border-amber-600/35 bg-amber-50 text-[#92400E] hover:bg-amber-100'
                  : 'cursor-pointer border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            <Cpu size={11} strokeWidth={1.5} className="shrink-0" />
            <span className="truncate">{hybridBadgeLabel}</span>
          </button>

          {onToggleInbox && (
            <button
              type="button"
              data-testid={`pwa-inbox-btn-${record.slug}`}
              aria-expanded={inboxOpen}
              onClick={onToggleInbox}
              className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition ${
                inboxOpen || inboxUnreadCount > 0
                  ? isLight
                    ? 'border-emerald-600/45 bg-emerald-600/12 text-[#059669]'
                    : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                  : isLight
                    ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Inbox size={12} strokeWidth={1.5} />
              <span>Inbox</span>
              {inboxUnreadCount > 0 && (
                <span className="rounded-full bg-emerald-400 px-1.5 font-mono text-[10px] font-semibold text-[#091510]">
                  {inboxUnreadCount}
                </span>
              )}
            </button>
          )}

          {pwaInstall.isStandalone || pwaInstall.isInstalled ? (
            <span
              data-testid="pwa-installed-badge"
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                  : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              <Check size={11} strokeWidth={1.5} />
              <span>Installed</span>
            </span>
          ) : (
            <button
              type="button"
              data-testid="pwa-install-btn"
              onClick={() => void pwaInstall.triggerInstall()}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                isLight
                  ? 'border-emerald-600/40 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
                  : 'border-emerald-500/45 bg-emerald-500/16 text-emerald-100 hover:bg-emerald-500/25'
              }`}
            >
              <Download size={12} strokeWidth={1.5} />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}

          {pwaInstall.guideOpen && (
            <div
              role="dialog"
              aria-label="Install Standalone App Guide"
              data-testid="pwa-install-guide-popover"
              className={`absolute right-0 top-9 z-50 w-80 rounded-xl border p-3.5 text-xs shadow-2xl backdrop-blur-2xl ${
                isLight
                  ? 'border-slate-900/[0.12] bg-white text-[#0F172A]'
                  : 'border-white/[0.12] bg-[#12141A] text-zinc-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Smartphone size={13} strokeWidth={1.5} className="text-emerald-400" />
                  <span>
                    {pwaInstall.isIosSafari ? 'Install on iPhone / iPad' : 'Install Standalone App'}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Close install guide"
                  onClick={pwaInstall.closeGuide}
                  className="rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                >
                  <X size={13} strokeWidth={1.5} />
                </button>
              </div>

              {pwaInstall.isIosSafari ? (
                <ol
                  className={`mt-2.5 space-y-2 text-[11.5px] ${
                    isLight ? 'text-[#475569]' : 'text-zinc-300'
                  }`}
                >
                  <li className="flex items-start gap-2">
                    <Share size={13} strokeWidth={1.5} className="mt-0.5 shrink-0 text-sky-400" />
                    <span>
                      1. Tap <strong>Share</strong> in the Safari toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <PlusSquare
                      size={13}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-emerald-400"
                    />
                    <span>
                      2. Choose <strong>Add to Home Screen</strong> to pin this Gadget with its custom
                      icon.
                    </span>
                  </li>
                </ol>
              ) : (
                <p
                  className={`mt-2 text-[11.5px] leading-relaxed ${
                    isLight ? 'text-[#475569]' : 'text-zinc-300'
                  }`}
                >
                  Open your browser menu and select <strong>Install App</strong> (Desktop Chrome /
                  Edge) or <strong>Add to Home Screen</strong> (Android WebAPK).
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            data-testid="theme-toggle-btn"
            aria-label={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            title={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
            onClick={onToggleTheme}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md border ${
              isLight
                ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-zinc-100'
            }`}
          >
            {isLight ? <Moon size={12} strokeWidth={1.5} /> : <Sun size={12} strokeWidth={1.5} />}
          </button>

          {!pwaInstall.isStandalone && (
            <button
              type="button"
              data-testid="pwa-open-studio-btn"
              onClick={onOpenStudio}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
                isLight
                  ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-zinc-100'
              }`}
            >
              <Layers size={11} strokeWidth={1.5} />
              <span className="hidden sm:inline">Studio</span>
            </button>
          )}
        </div>
      </header>

      {pwaInstall.installHint && !pwaInstall.guideOpen && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 border-b px-3.5 py-1.5 text-xs ${
            isLight
              ? 'border-emerald-600/25 bg-emerald-50 text-[#065F46]'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100'
          }`}
        >
          <span>{pwaInstall.installHint}</span>
          <button
            type="button"
            aria-label="Dismiss install hint"
            onClick={pwaInstall.dismissInstallHint}
            className="rounded p-0.5 hover:bg-white/10"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>
      )}
    </>
  );
};
