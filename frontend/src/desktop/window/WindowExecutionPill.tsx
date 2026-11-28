import React from 'react';
import { isDirectChromeNanoAvailable } from '../../ai/hybridEngine';
import type { OsThemeMode } from '../../config/env';
import type { UiDictionary } from '../../i18n/en';
import type { SandboxActivityState } from '../../runtime';

export interface WindowExecutionPillProps {
  activity: SandboxActivityState;
  theme: OsThemeMode;
  dict: UiDictionary;
}

export const WindowExecutionPill: React.FC<WindowExecutionPillProps> = ({
  activity,
  theme,
  dict,
}) => {
  const isLight = theme === 'light';

  if (activity.state === 'running_nano') {
    const hasLocal = isDirectChromeNanoAvailable();
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
          hasLocal
            ? isLight
              ? 'border-emerald-600/35 bg-emerald-600/10 text-[#059669]'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
            : isLight
              ? 'border-sky-600/35 bg-sky-500/10 text-sky-700'
              : 'border-sky-400/35 bg-sky-400/15 text-sky-200'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 animate-ping rounded-full ${
            hasLocal ? (isLight ? 'bg-[#059669]' : 'bg-emerald-400') : isLight ? 'bg-sky-600' : 'bg-sky-400'
          }`}
        />
        <span>{hasLocal ? 'Running gemini-nano...' : 'Running Cloud Fallback...'}</span>
      </span>
    );
  }

  if (activity.state === 'running_master') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
          isLight
            ? 'border-amber-600/35 bg-amber-500/12 text-[#D97706]'
            : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 animate-ping rounded-full ${
            isLight ? 'bg-[#D97706]' : 'bg-amber-400'
          }`}
        />
        <span>{dict.windowChrome.masterBadge}...</span>
      </span>
    );
  }

  if (activity.state === 'completed') {
    if (activity.source === 'on_device') {
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
            isLight
              ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
              : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-[#059669]' : 'bg-emerald-400'}`}
          />
          <span>
            {dict.windowChrome.localBadge} · {activity.latencyMs}ms
          </span>
        </span>
      );
    }

    if (activity.source === 'in_cloud_fallback') {
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
            isLight
              ? 'border-sky-600/30 bg-sky-500/10 text-sky-700'
              : 'border-sky-400/35 bg-sky-400/15 text-sky-200'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-sky-600' : 'bg-sky-400'}`} />
          <span>
            {activity.modelUsed ?? dict.windowChrome.cloudFallbackBadge} · {activity.latencyMs}ms
          </span>
        </span>
      );
    }

    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
          isLight
            ? 'border-amber-600/30 bg-amber-500/12 text-[#D97706]'
            : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-[#D97706]' : 'bg-amber-400'}`}
        />
        <span>
          {dict.windowChrome.masterBadge} · {activity.latencyMs}ms
        </span>
      </span>
    );
  }

  if (!isDirectChromeNanoAvailable()) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
          isLight
            ? 'border-sky-600/30 bg-sky-500/10 text-sky-700'
            : 'border-sky-400/35 bg-sky-400/15 text-sky-200'
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-sky-600' : 'bg-sky-400'}`} />
        <span>{dict.windowChrome.cloudFallbackBadge}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
        isLight
          ? 'border-emerald-600/28 bg-emerald-600/10 text-[#059669]'
          : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isLight ? 'bg-[#059669]' : 'bg-emerald-400'}`}
      />
      <span>{dict.windowChrome.localBadge}</span>
    </span>
  );
};
