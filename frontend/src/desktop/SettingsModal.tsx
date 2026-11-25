import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { SessionState } from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import { AiPreferencesPanel } from './settings/AiPreferencesPanel';
import { SessionAccountPanel } from './settings/SessionAccountPanel';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme?: OsThemeMode;
  cfg: FrontendEnv;
  dict: UiDictionary;
  session: SessionState | null;
  onRedeemJudgeInvite?: (code: string) => Promise<void>;
  onClaimAccount: (params: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  onArchitectModelSaved?: (modelId: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  theme = 'dark',
  cfg,
  dict,
  session,
  onRedeemJudgeInvite,
  onClaimAccount,
  onArchitectModelSaved,
}) => {
  const isLight = theme === 'light';
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!open) return null;

  const inputClasses = isLight
    ? 'w-full rounded-md border border-slate-900/15 bg-white px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600/50 focus:outline-none'
    : 'w-full rounded-md border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace & Cloud AI Connection Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        className={`max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border p-5 shadow-2xl ${
          isLight
            ? 'border-slate-900/[0.12] bg-white text-[#0F172A]'
            : 'border-white/[0.12] bg-[#12141A] text-zinc-100'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b pb-3.5 ${
            isLight ? 'border-slate-900/[0.09]' : 'border-white/[0.08]'
          }`}
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight">
              Workspace Session &amp; AI Architect Preferences
            </h2>
            <p className={`mt-0.5 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              Active Architect:{' '}
              <span className={`font-mono ${isLight ? 'text-[#D97706]' : 'text-amber-300'}`}>
                {cfg.architectModel}
              </span>{' '}
              · Hybrid Safety Net:{' '}
              <span className={`font-mono ${isLight ? 'text-sky-700' : 'text-sky-300'}`}>
                {cfg.fallbackModel}
              </span>
            </p>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className={`flex h-7 w-7 items-center justify-center rounded-md border ${
              isLight
                ? 'border-slate-900/12 text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                : 'border-white/10 text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
            }`}
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        {statusMessage && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              isLight
                ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-200'
            }`}
          >
            <Check
              size={14}
              strokeWidth={1.5}
              className={`shrink-0 ${isLight ? 'text-[#059669]' : 'text-emerald-400'}`}
            />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              isLight
                ? 'border-red-500/35 bg-red-50 text-red-800'
                : 'border-red-500/35 bg-red-500/12 text-red-200'
            }`}
          >
            {errorMessage}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <SessionAccountPanel
            isLight={isLight}
            inputClasses={inputClasses}
            dict={dict}
            session={session}
            onRedeemJudgeInvite={onRedeemJudgeInvite}
            onClaimAccount={onClaimAccount}
            onStatus={setStatusMessage}
            onError={setErrorMessage}
          />
          <AiPreferencesPanel
            isLight={isLight}
            inputClasses={inputClasses}
            cfg={cfg}
            session={session}
            canUseCarbonModels={Boolean(
              session?.permissions?.can_use_carbon_models || session?.user.role === 'judge'
            )}
            onArchitectModelSaved={onArchitectModelSaved}
            onStatus={setStatusMessage}
            onError={setErrorMessage}
          />
        </div>
      </div>
    </div>
  );
};
