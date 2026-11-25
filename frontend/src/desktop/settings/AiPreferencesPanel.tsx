import React, { useState } from 'react';
import { Cpu, Loader2, Shield, SlidersHorizontal } from 'lucide-react';
import { updateMySettings } from '../../api/authMeClient';
import { isAuthenticatedSession, type SessionState } from '../../api/types';
import type { FrontendEnv } from '../../config/env';
import {
  loadRuntimeFirebaseOverrides,
  saveRuntimeFirebaseOverrides,
} from '../../config/runtimeKeys';

export interface AiPreferencesPanelProps {
  isLight: boolean;
  inputClasses: string;
  cfg: FrontendEnv;
  session?: SessionState | null;
  canUseCarbonModels?: boolean;
  onArchitectModelSaved?: (modelId: string) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const AiPreferencesPanel: React.FC<AiPreferencesPanelProps> = ({
  isLight,
  inputClasses,
  cfg,
  session = null,
  canUseCarbonModels = false,
  onArchitectModelSaved,
  onStatus,
  onError,
}) => {
  const init = loadRuntimeFirebaseOverrides();
  const [architectModel, setArchitectModel] = useState(init.architectModel ?? cfg.architectModel);
  const [saving, setSaving] = useState(false);

  const labelCls = `mb-1 block font-mono text-[10.5px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`;
  const monoInputCls = `${inputClasses} font-mono`;

  const handleSaveModelPreference = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    onError(null);
    onStatus(null);
    try {
      saveRuntimeFirebaseOverrides({ architectModel });
      if (isAuthenticatedSession(session)) {
        await updateMySettings({ preferredArchitectModel: architectModel });
      }
      onArchitectModelSaved?.(architectModel);
      onStatus(`Cloud Architect model preference saved (${architectModel}).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSaveModelPreference}
      className={`space-y-3 rounded-lg border p-3.5 ${
        isLight ? 'border-slate-900/[0.09] bg-slate-50' : 'border-white/[0.08] bg-[#171A22]'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <SlidersHorizontal
            size={13}
            strokeWidth={1.5}
            className={isLight ? 'text-[#059669]' : 'text-emerald-400'}
          />
          <span>AI Architect &amp; Local Runtime Preferences</span>
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
            isLight
              ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
              : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
          }`}
        >
          Server Ledger Governed
        </span>
      </div>

      <div
        className={`rounded-md border p-2.5 text-[11px] leading-relaxed ${
          isLight
            ? 'border-emerald-600/25 bg-emerald-50 text-[#065F46]'
            : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
        }`}
      >
        <div className="flex items-center gap-1.5 font-medium">
          <Cpu size={12} strokeWidth={1.5} className="shrink-0" />
          <span>Chrome Built-in Gemini Nano 3B · Always $0.00 / 0.00 cr on-device</span>
        </div>
      </div>

      <p className={`flex items-start gap-1.5 text-[11px] leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
        <Shield size={12} strokeWidth={1.5} className="mt-0.5 shrink-0 text-sky-400" />
        <span>
          Cloud Gemini compilation and Code Mode execute exclusively through the authenticated
          backend Credit Ledger. Zero API keys are stored in the browser.
        </span>
      </p>

      <div>
        <label className={labelCls}>Cloud Architect Model</label>
        <select
          value={architectModel}
          onChange={(e) => setArchitectModel(e.target.value)}
          aria-label="Cloud Architect Model"
          className={monoInputCls}
        >
          <option value="gemini-3.8-flash">gemini-3.8-flash (Cloud Master Primary)</option>
          <option value="gemini-3.5-flash">gemini-3.5-flash (Balanced Low-Latency)</option>
          <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Ultra-Fast Economy)</option>
          <option value="carbon-architect" disabled={!canUseCarbonModels}>
            carbon-architect {canUseCarbonModels ? '(VIP / Judge Tier)' : '(Requires Pro / Judge VIP)'}
          </option>
        </select>
      </div>

      <button
        type="submit"
        disabled={saving}
        className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
          isLight
            ? 'border-emerald-600/40 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
            : 'border-emerald-500/45 bg-emerald-500/16 text-emerald-100 hover:bg-emerald-500/25'
        }`}
      >
        {saving && <Loader2 size={12} strokeWidth={1.5} className="animate-spin" />}
        <span>Save Model Preference</span>
      </button>
    </form>
  );
};
