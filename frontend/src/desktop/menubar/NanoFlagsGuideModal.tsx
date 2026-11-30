import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Cpu, LogIn, ShieldCheck, Smartphone, X } from 'lucide-react';
import { OPEN_NANO_GUIDE_EVENT } from '../../ai/firebaseClient';
import { ensureOfflineSession } from '../../api/offlineVault';
import { isAuthenticatedSession } from '../../api/types';
import type { OsThemeMode } from '../../config/env';

export interface NanoFlagsGuideModalProps {
  open: boolean;
  onClose: () => void;
  theme: OsThemeMode;
  isGuest?: boolean;
  onOpenAuth?: () => void;
  onTriggerWarmup?: () => void;
}

interface FlagStep {
  step: number;
  url: string;
  targetValue: string;
  note: string;
}

const CHROME_NANO_FLAGS: FlagStep[] = [
  {
    step: 1,
    url: 'chrome://flags/#optimization-guide-on-device-model',
    targetValue: 'Enabled BypassPerfRequirement',
    note: 'Enables Chrome on-device Gemini Nano 3B model weights.',
  },
  {
    step: 2,
    url: 'chrome://flags/#prompt-api-for-gemini-nano',
    targetValue: 'Enabled',
    note: 'Exposes window.LanguageModel Prompt API for $0.00 local inference.',
  },
  {
    step: 3,
    url: 'chrome://flags/#prompt-api-for-gemini-nano-multimodal-input',
    targetValue: 'Enabled',
    note: 'Enables local multimodal Vision / OCR for receipts and screenshots.',
  },
];

function detectMobileViewportOrUa(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

export function useGlobalNanoGuideListener(onOpen: () => void): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => onOpen();
    window.addEventListener(OPEN_NANO_GUIDE_EVENT, handler);
    return () => window.removeEventListener(OPEN_NANO_GUIDE_EVENT, handler);
  }, [onOpen]);
}

export const NanoFlagsGuideModal: React.FC<NanoFlagsGuideModalProps> = ({
  open,
  onClose,
  theme,
  isGuest,
  onOpenAuth,
  onTriggerWarmup,
}) => {
  const isLight = theme === 'light';
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const isMobile = detectMobileViewportOrUa();
  const effectiveIsGuest = isGuest ?? !isAuthenticatedSession(ensureOfflineSession());

  const handleCopy = useCallback(async (text: string) => {
    try {
      await navigator?.clipboard?.writeText?.(text);
    } catch {
      // Fallback ignored in restricted test contexts
    }
    setCopiedUrl(text);
    setTimeout(() => setCopiedUrl((prev) => (prev === text ? null : prev)), 2000);
  }, []);

  const handleSignInAction = useCallback(() => {
    onClose();
    if (onOpenAuth) {
      onOpenAuth();
      return;
    }
    if (typeof window !== 'undefined') {
      const returnTo = `${window.location.pathname || '/'}${window.location.search || ''}`;
      window.location.assign(`/auth?tab=signin&returnTo=${encodeURIComponent(returnTo)}`);
    }
  }, [onClose, onOpenAuth]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Enable Chrome Built-in Gemini Nano ($0.00 Local Mode)"
      data-testid="nano-flags-guide-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div
        className={`w-full max-w-xl rounded-2xl border p-5 text-xs shadow-2xl ${
          isLight
            ? 'border-slate-900/[0.12] bg-white text-[#0F172A]'
            : 'border-white/[0.12] bg-[#12141A] text-zinc-100'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-3 border-b pb-3.5 ${
            isLight ? 'border-slate-900/[0.09]' : 'border-white/[0.08]'
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              {isMobile ? (
                <Smartphone size={15} strokeWidth={1.6} className="text-emerald-400" />
              ) : (
                <Cpu size={15} strokeWidth={1.6} className="text-emerald-400" />
              )}
              <h2 className="text-sm font-semibold tracking-tight">
                {isMobile
                  ? 'Hybrid Cloud Safety Net Required on Mobile'
                  : 'Enable Chrome Built-in Gemini Nano ($0.00 Local Mode)'}
              </h2>
            </div>
            <p className={`mt-1 leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              {isMobile ? (
                <>
                  Mobile browsers do not expose desktop <code>window.LanguageModel</code> yet, so
                  GadgetOS automatically routes prompts through the{' '}
                  <strong>Hybrid Cloud Safety Net</strong> via Firebase AI Logic. Sign in for{' '}
                  <strong>+50 free Starter Credits</strong> (or open your Judge VIP link) to run
                  this app on mobile right now.
                </>
              ) : (
                <>
                  Local Gemini Nano is currently disabled in this browser. Authenticated &amp; Judge
                  VIP workspaces automatically run on the <strong>Hybrid Cloud Safety Net</strong>{' '}
                  so apps never break on Safari, mobile, or standard Chrome.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Local Nano setup guide"
            onClick={onClose}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
              isLight
                ? 'border-slate-900/12 text-[#475569] hover:bg-slate-100'
                : 'border-white/10 text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
            }`}
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        {!isMobile && (
          <>
            <div className="mt-3.5 space-y-2.5">
              <span
                className={`block font-mono text-[10.5px] uppercase tracking-wider ${
                  isLight ? 'text-[#475569]' : 'text-zinc-400'
                }`}
              >
                Paste in Chrome Address Bar (Desktop Chrome 138+)
              </span>

              {CHROME_NANO_FLAGS.map((item) => {
                const isCopied = copiedUrl === item.url;
                return (
                  <div
                    key={item.url}
                    className={`rounded-xl border p-3 ${
                      isLight
                        ? 'border-slate-900/[0.08] bg-slate-50'
                        : 'border-white/[0.08] bg-[#0B0D11]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className="break-all font-mono text-[11px] font-semibold text-emerald-400">
                        {item.step}. {item.url}
                      </code>
                      <button
                        type="button"
                        data-testid={`copy-nano-flag-${item.step}`}
                        onClick={() => void handleCopy(item.url)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10.5px] font-medium transition ${
                          isCopied
                            ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-300'
                            : isLight
                              ? 'border-slate-900/15 bg-white text-[#0F172A] hover:bg-slate-100'
                              : 'border-white/12 bg-[#171A22] text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        {isCopied ? <Check size={11} strokeWidth={1.6} /> : <Copy size={11} strokeWidth={1.5} />}
                        <span>{isCopied ? 'Copied' : 'Copy URL'}</span>
                      </button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className={isLight ? 'text-[#475569]' : 'text-zinc-400'}>{item.note}</span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-medium ${
                          isLight
                            ? 'border-amber-600/30 bg-amber-50 text-[#92400E]'
                            : 'border-amber-500/35 bg-amber-500/12 text-amber-200'
                        }`}
                      >
                        Set: {item.targetValue}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              className={`mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-[11px] ${
                isLight
                  ? 'border-sky-600/25 bg-sky-50 text-sky-900'
                  : 'border-sky-400/25 bg-sky-400/10 text-sky-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck size={13} strokeWidth={1.5} className="shrink-0" />
                <span>
                  After relaunching Chrome, inspect download progress at{' '}
                  <code className="font-mono">chrome://on-device-internals</code>.
                </span>
              </span>
              <button
                type="button"
                onClick={() => void handleCopy('chrome://on-device-internals')}
                className="rounded border border-current/30 px-2 py-0.5 font-mono text-[10px] font-medium hover:bg-white/10"
              >
                {copiedUrl === 'chrome://on-device-internals' ? 'Copied' : 'Copy Internals'}
              </button>
            </div>
          </>
        )}

        {isMobile && (
          <div
            className={`mt-3.5 rounded-xl border p-3.5 text-[11.5px] leading-relaxed ${
              isLight
                ? 'border-emerald-600/25 bg-emerald-50 text-emerald-950'
                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100'
            }`}
          >
            <div className="font-semibold">Zero Unauthenticated Cloud Drain</div>
            <p className="mt-1 opacity-90">
              Unauthenticated guest tabs carry 0 cloud credits. Sign in once inside this installed
              PWA to activate your Cloud Safety Net wallet, or open GadgetOS on Desktop Chrome 138+
              to run local Gemini Nano offline for $0.00.
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {!isMobile && onTriggerWarmup && (
            <button
              type="button"
              onClick={() => {
                onTriggerWarmup();
                onClose();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition ${
                isLight
                  ? 'border-slate-900/15 bg-slate-100 text-[#0F172A] hover:bg-slate-200'
                  : 'border-white/12 bg-white/[0.06] text-zinc-200 hover:bg-white/12'
              }`}
            >
              <Cpu size={12} strokeWidth={1.5} />
              <span>Re-Check Local Nano</span>
            </button>
          )}
          {effectiveIsGuest && (
            <button
              type="button"
              data-testid="nano-guide-signin-btn"
              onClick={handleSignInAction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-600 dark:text-emerald-200 hover:bg-emerald-500/30"
            >
              <LogIn size={12} strokeWidth={1.5} />
              <span>Sign In (+50 cr) for Cloud Safety Net</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`rounded-lg border px-3 py-1.5 font-medium ${
              isLight
                ? 'border-slate-900/15 bg-white text-[#0F172A]'
                : 'border-white/12 bg-[#171A22] text-zinc-100'
            }`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
