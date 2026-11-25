import React from 'react';
import { GitFork, History, Loader2 } from 'lucide-react';
import type { GadgetVersionSnapshot } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';

export interface VersionTimelineBarProps {
  currentVersion: number;
  versions: GadgetVersionSnapshot[];
  theme?: OsThemeMode;
  isSwitchingVersion?: boolean;
  isForking?: boolean;
  onSelectVersion?: (version: number) => void;
  onForkGadget?: () => void;
}

export const VersionTimelineBar: React.FC<VersionTimelineBarProps> = ({
  currentVersion,
  versions,
  theme = 'dark',
  isSwitchingVersion = false,
  isForking = false,
  onSelectVersion,
  onForkGadget,
}) => {
  const isLight = theme === 'light';
  const orderedVersions =
    versions.length > 0
      ? [...versions].sort((a, b) => a.version - b.version)
      : [{ version: currentVersion, createdAt: '' }];

  return (
    <div
      data-testid="brain-version-timeline"
      className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
        isLight
          ? 'border-slate-900/[0.08] bg-white'
          : 'border-white/[0.07] bg-[#12141A]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
            isLight ? 'text-[#475569]' : 'text-zinc-400'
          }`}
        >
          <History size={12} strokeWidth={1.5} />
          <span>Versions:</span>
        </span>

        {orderedVersions.map((entry) => {
          const isActive = entry.version === currentVersion;
          return (
            <button
              key={entry.version}
              type="button"
              data-testid={`brain-version-pill-v${entry.version}`}
              aria-pressed={isActive}
              disabled={isSwitchingVersion || !onSelectVersion}
              onClick={() => {
                if (!isActive && onSelectVersion) {
                  onSelectVersion(entry.version);
                }
              }}
              className={`rounded border px-2 py-0.5 font-mono text-[10.5px] transition disabled:cursor-default ${
                isActive
                  ? isLight
                    ? 'border-emerald-600/40 bg-emerald-600/12 font-semibold text-[#059669]'
                    : 'border-emerald-500/45 bg-emerald-500/18 font-semibold text-emerald-200'
                  : isLight
                    ? 'border-slate-900/12 bg-slate-50 text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100'
              }`}
            >
              v{entry.version}
            </button>
          );
        })}

        {isSwitchingVersion && (
          <Loader2 size={12} strokeWidth={1.5} className="animate-spin text-emerald-400" />
        )}
      </div>

      {onForkGadget && (
        <button
          type="button"
          data-testid="brain-fork-copy-btn"
          disabled={isForking}
          onClick={onForkGadget}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
            isLight
              ? 'border-slate-900/15 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
              : 'border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.1]'
          }`}
        >
          {isForking ? (
            <Loader2 size={12} strokeWidth={1.5} className="animate-spin" />
          ) : (
            <GitFork size={12} strokeWidth={1.5} />
          )}
          <span>Fork as Copy</span>
        </button>
      )}
    </div>
  );
};
