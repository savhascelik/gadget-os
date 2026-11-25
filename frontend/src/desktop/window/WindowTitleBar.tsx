import React from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  Minus,
  Share2,
  Sliders,
  Smartphone,
  X,
} from 'lucide-react';
import type { DesktopGadgetRecord, WindowLayoutState } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { UiDictionary } from '../../i18n/en';
import type { SandboxActivityState } from '../../runtime';
import { GadgetIcon } from '../GadgetIcon';
import { BusSourceFilterPopover } from './BusSourceFilterPopover';

export interface WindowTitleBarProps {
  record: DesktopGadgetRecord;
  installedGadgets: DesktopGadgetRecord[];
  pinnedBusSourceGadgetId: string | null;
  theme: OsThemeMode;
  dict: UiDictionary;
  activity: SandboxActivityState;
  brainOpen: boolean;
  onToggleBrain: () => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onSelectBusSource: (sourceGadgetId: string | null) => void;
  onOpenPwa: () => void;
  onPopOut: () => void;
  onShare: () => void;
  onUpdateWindow: (id: string, patch: Partial<WindowLayoutState>) => void;
}

export const WindowTitleBar: React.FC<WindowTitleBarProps> = ({
  record,
  installedGadgets,
  pinnedBusSourceGadgetId,
  theme,
  dict,
  activity,
  brainOpen,
  onToggleBrain,
  onPointerDown,
  onSelectBusSource,
  onOpenPwa,
  onPopOut,
  onShare,
  onUpdateWindow,
}) => {
  const isLight = theme === 'light';
  const { windowState } = record;

  const actionBtnClasses = isLight
    ? 'border-slate-900/12 bg-white text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
    : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08] hover:text-zinc-100';

  const winCtrlBtnClasses = isLight
    ? 'text-[#475569] hover:bg-slate-200/70 hover:text-[#0F172A]'
    : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100';

  const renderExecutionPill = () => {
    if (activity.state === 'running_nano') {
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
            isLight
              ? 'border-emerald-600/35 bg-emerald-600/10 text-[#059669]'
              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 animate-ping rounded-full ${
              isLight ? 'bg-[#059669]' : 'bg-emerald-400'
            }`}
          />
          <span>Running Nano...</span>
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
              {dict.windowChrome.cloudFallbackBadge} · {activity.latencyMs}ms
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

  return (
    <header
      data-testid={`window-titlebar-${record.slug}`}
      onPointerDown={onPointerDown}
      className={`flex h-10 shrink-0 cursor-grab select-none items-center justify-between gap-2 border-b px-3 active:cursor-grabbing ${
        isLight
          ? 'border-slate-900/[0.09] bg-slate-50/95'
          : 'border-white/[0.08] bg-[#151821]/90'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
            isLight
              ? 'border-slate-900/10 bg-white text-[#0F172A]'
              : 'border-white/[0.08] bg-[#1C202B] text-zinc-200'
          }`}
        >
          <GadgetIcon name={record.iconName} size={14} strokeWidth={1.5} />
        </span>
        <span
          className={`truncate text-[13px] font-semibold tracking-[-0.015em] ${
            isLight ? 'text-[#0F172A]' : 'text-zinc-100'
          }`}
        >
          {record.title}
        </span>
        <span
          className={`hidden rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline ${
            isLight
              ? 'border-slate-900/10 bg-white text-[#475569]'
              : 'border-white/[0.08] bg-white/[0.03] text-zinc-400'
          }`}
        >
          v{record.version}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {renderExecutionPill()}

        <BusSourceFilterPopover
          currentGadget={record}
          installedGadgets={installedGadgets}
          pinnedSourceId={pinnedBusSourceGadgetId}
          theme={theme}
          actionBtnClasses={actionBtnClasses}
          onSelectSource={onSelectBusSource}
        />

        <button
          type="button"
          aria-expanded={brainOpen}
          onClick={onToggleBrain}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-medium transition ${
            brainOpen
              ? isLight
                ? 'border-emerald-600/40 bg-emerald-600/12 text-[#059669]'
                : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
              : actionBtnClasses
          }`}
        >
          <Sliders size={12} strokeWidth={1.5} />
          <span>{dict.windowChrome.inspectBrain}</span>
        </button>

        <button
          type="button"
          data-testid={`window-pwa-btn-${record.slug}`}
          title="Open Installable Standalone App (PWA)"
          aria-label="Open Standalone App (PWA)"
          onClick={onOpenPwa}
          className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] transition ${actionBtnClasses}`}
        >
          <Smartphone size={12} strokeWidth={1.5} />
          <span className="hidden lg:inline">App (PWA)</span>
        </button>

        <button
          type="button"
          title={dict.windowChrome.popOutTab}
          aria-label={dict.windowChrome.popOutTab}
          onClick={onPopOut}
          className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] transition ${actionBtnClasses}`}
        >
          <ExternalLink size={12} strokeWidth={1.5} />
          <span className="hidden lg:inline">Pop Out</span>
        </button>

        <button
          type="button"
          title={dict.windowChrome.shareLink}
          aria-label={dict.windowChrome.shareLink}
          onClick={onShare}
          className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] transition ${actionBtnClasses}`}
        >
          <Share2 size={12} strokeWidth={1.5} />
          <span className="hidden lg:inline">Share</span>
        </button>

        <div
          className={`ml-1 flex items-center gap-1 border-l pl-2 ${
            isLight ? 'border-slate-900/10' : 'border-white/[0.08]'
          }`}
        >
          <button
            type="button"
            aria-label={dict.windowChrome.minimize}
            title={dict.windowChrome.minimize}
            onClick={() => onUpdateWindow(record.id, { isMinimized: true })}
            className={`flex h-6 w-6 items-center justify-center rounded transition ${winCtrlBtnClasses}`}
          >
            <Minus size={13} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            aria-label={dict.windowChrome.maximize}
            title={dict.windowChrome.maximize}
            onClick={() => onUpdateWindow(record.id, { isMaximized: !windowState.isMaximized })}
            className={`flex h-6 w-6 items-center justify-center rounded transition ${winCtrlBtnClasses}`}
          >
            {windowState.isMaximized ? (
              <Minimize2 size={12} strokeWidth={1.5} />
            ) : (
              <Maximize2 size={12} strokeWidth={1.5} />
            )}
          </button>
          <button
            type="button"
            aria-label={dict.windowChrome.close}
            title={dict.windowChrome.close}
            onClick={() => onUpdateWindow(record.id, { isOpen: false, isMinimized: false })}
            className={`flex h-6 w-6 items-center justify-center rounded transition ${
              isLight
                ? 'text-[#475569] hover:bg-red-500/15 hover:text-red-600'
                : 'text-zinc-400 hover:bg-red-500/20 hover:text-red-300'
            }`}
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </header>
  );
};
