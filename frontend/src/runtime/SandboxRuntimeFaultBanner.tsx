import React from 'react';
import type { OsThemeMode } from '../config/env';

export interface SandboxRuntimeFaultBannerProps {
  message: string;
  theme: OsThemeMode;
  canAutoHeal: boolean;
  busyHealing: boolean;
  onAutoHeal: () => void;
  onDismiss: () => void;
}

export const SandboxRuntimeFaultBanner: React.FC<SandboxRuntimeFaultBannerProps> = ({
  message,
  theme,
  canAutoHeal,
  busyHealing,
  onAutoHeal,
  onDismiss,
}) => {
  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-2 border-b border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs ${
        theme === 'light' ? 'text-red-700' : 'text-red-200'
      }`}
    >
      <span className="min-w-0 flex-1 truncate font-mono">{message}</span>
      <div className="flex shrink-0 items-center gap-1.5">
        {canAutoHeal && (
          <button
            type="button"
            data-testid="auto-heal-runtime-btn"
            disabled={busyHealing}
            onClick={onAutoHeal}
            className={`rounded border px-2.5 py-0.5 text-[11px] font-medium transition disabled:opacity-60 ${
              theme === 'light'
                ? 'border-amber-600/45 bg-amber-500/15 text-amber-900 hover:bg-amber-500/25'
                : 'border-amber-400/45 bg-amber-500/18 text-amber-200 hover:bg-amber-500/28'
            }`}
          >
            {busyHealing ? 'Healing...' : 'Auto-Heal with Master'}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="rounded border border-red-400/30 px-2 py-0.5 text-[11px] hover:bg-red-500/20"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
};
