import React from 'react';
import { Check } from 'lucide-react';
import type { OsThemeMode } from '../../config/env';

export interface ShareBannerInfo {
  shareSlug: string;
  fullUrl: string;
  queryUrl: string;
  copied: boolean;
}

export interface ShareBannerProps {
  shareInfo: ShareBannerInfo;
  theme: OsThemeMode;
  onNavigateSharedPreview?: (slug: string) => void;
  onDismiss: () => void;
}

export const ShareBanner: React.FC<ShareBannerProps> = ({
  shareInfo,
  theme,
  onNavigateSharedPreview,
  onDismiss,
}) => {
  const isLight = theme === 'light';

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-1.5 text-xs ${
        isLight
          ? 'border-emerald-600/25 bg-emerald-50 text-[#065F46]'
          : 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-100'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Check
          size={13}
          strokeWidth={1.5}
          className={`shrink-0 ${isLight ? 'text-[#059669]' : 'text-emerald-400'}`}
        />
        <span className="truncate font-mono text-[11px]">{shareInfo.fullUrl}</span>
        <span className="hidden text-[11px] opacity-80 md:inline">
          (Runs $0.00 on visitor device)
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {onNavigateSharedPreview && (
          <button
            type="button"
            onClick={() => onNavigateSharedPreview(shareInfo.shareSlug)}
            className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
              isLight
                ? 'border-emerald-600/35 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
            }`}
          >
            Preview Shared View
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className={`rounded border px-1.5 py-0.5 text-[11px] ${
            isLight
              ? 'border-slate-900/15 text-[#475569] hover:bg-slate-200/60'
              : 'border-white/10 text-zinc-300 hover:bg-white/10'
          }`}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
};
