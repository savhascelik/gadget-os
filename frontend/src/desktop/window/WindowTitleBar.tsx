import React from 'react';
import {
  ExternalLink,
  Globe,
  Inbox,
  Link2,
  Maximize2,
  Minimize2,
  Minus,
  Share2,
  Sliders,
  X,
} from 'lucide-react';
import type { DesktopGadgetRecord, WindowLayoutState } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { UiDictionary } from '../../i18n/en';
import type { SandboxActivityState } from '../../runtime';
import { GadgetIcon } from '../GadgetIcon';
import { BusSourceFilterPopover } from './BusSourceFilterPopover';
import { WindowExecutionPill } from './WindowExecutionPill';

export interface WindowTitleBarProps {
  record: DesktopGadgetRecord;
  installedGadgets: DesktopGadgetRecord[];
  pinnedBusSourceGadgetId: string | null;
  theme: OsThemeMode;
  dict: UiDictionary;
  activity: SandboxActivityState;
  brainOpen: boolean;
  onToggleBrain: () => void;
  inboxOpen?: boolean;
  inboxUnreadCount?: number;
  inboxAdaptingCount?: number;
  onToggleInbox?: () => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onSelectBusSource: (sourceGadgetId: string | null) => void;
  onOpenPwa: () => void;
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
  inboxOpen = false,
  inboxUnreadCount = 0,
  inboxAdaptingCount = 0,
  onToggleInbox,
  onPointerDown,
  onSelectBusSource,
  onOpenPwa,
  onShare,
  onUpdateWindow,
}) => {
  const isLight = theme === 'light';
  const { windowState } = record;

  const ghostSegmentBtn = isLight
    ? 'text-[#475569] hover:bg-slate-900/[0.06] hover:text-[#0F172A]'
    : 'text-zinc-300 hover:bg-white/[0.08] hover:text-zinc-100';

  const winCtrlBtnClasses = isLight
    ? 'text-[#475569] hover:bg-slate-200/70 hover:text-[#0F172A]'
    : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100';

  const hasUnread = inboxUnreadCount > 0;
  const activeInboxHighlight = inboxOpen || hasUnread || inboxAdaptingCount > 0;

  return (
    <header
      data-testid={`window-titlebar-${record.slug}`}
      onPointerDown={onPointerDown}
      className={`flex h-10 shrink-0 cursor-grab select-none items-center justify-between gap-2 border-b px-2.5 active:cursor-grabbing ${
        isLight
          ? 'border-slate-900/[0.09] bg-slate-50/95'
          : 'border-white/[0.08] bg-[#151821]/92'
      }`}
    >
      {/* Left: App Icon + Guaranteed Readable Title + Version */}
      <div className="flex min-w-0 flex-1 items-center gap-2 pr-1">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
            isLight
              ? 'border-slate-900/10 bg-white text-[#0F172A]'
              : 'border-white/[0.08] bg-[#1C202B] text-zinc-200'
          }`}
        >
          <GadgetIcon name={record.iconName} size={13.5} strokeWidth={1.5} />
        </span>
        <span
          className={`min-w-0 truncate text-[12.5px] font-semibold tracking-[-0.015em] ${
            isLight ? 'text-[#0F172A]' : 'text-zinc-100'
          }`}
        >
          {record.title}
        </span>
        <span
          className={`hidden shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] sm:inline ${
            isLight
              ? 'border-slate-900/10 bg-white text-[#475569]'
              : 'border-white/[0.08] bg-white/[0.03] text-zinc-400'
          }`}
        >
          v{record.version}
        </span>
        {record.visibility === 'public_store' && (
          <span
            data-testid={`window-public-pill-${record.slug}`}
            className={`hidden shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium md:inline-flex ${
              isLight
                ? 'border-sky-600/30 bg-sky-50 text-sky-800'
                : 'border-sky-400/30 bg-sky-400/12 text-sky-200'
            }`}
          >
            <Globe size={9.5} strokeWidth={1.6} />
            <span>Public</span>
          </span>
        )}
        {record.visibility === 'unlisted' && (
          <span
            className={`hidden shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium md:inline-flex ${
              isLight
                ? 'border-amber-600/30 bg-amber-50 text-[#92400E]'
                : 'border-amber-500/30 bg-amber-500/12 text-amber-200'
            }`}
          >
            <Link2 size={9.5} strokeWidth={1.6} />
            <span>Shared</span>
          </span>
        )}
      </div>

      {/* Right: Compact Telemetry Pill + Unified Segmented Action Capsule + Window Controls */}
      <div className="flex shrink-0 items-center gap-1.5" data-no-drag="true">
        <WindowExecutionPill activity={activity} theme={theme} dict={dict} />

        <div
          className={`inline-flex items-center gap-0.5 rounded-lg border p-0.5 ${
            isLight
              ? 'border-slate-900/[0.1] bg-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
              : 'border-white/[0.09] bg-[#0E1016]/85'
          }`}
        >
          {onToggleInbox && (
            <button
              type="button"
              data-testid={`window-inbox-btn-${record.slug}`}
              aria-label="Inbox"
              aria-expanded={inboxOpen}
              onClick={onToggleInbox}
              title="Inter-App Inbox & Schema Adapter"
              className={`inline-flex h-6 items-center justify-center gap-1 rounded-[5px] px-1.5 text-[11px] font-medium transition ${
                activeInboxHighlight
                  ? isLight
                    ? 'bg-emerald-600/14 text-[#059669]'
                    : 'bg-emerald-500/18 text-emerald-200'
                  : ghostSegmentBtn
              }`}
            >
              <Inbox size={12.5} strokeWidth={1.5} />
              <span className="sr-only">Inbox</span>
              {hasUnread && (
                <span
                  data-testid={`window-inbox-unread-${record.slug}`}
                  className={`inline-flex items-center gap-1 rounded-full px-1.5 font-mono text-[10px] font-semibold ${
                    isLight ? 'bg-[#059669] text-white' : 'bg-emerald-400 text-[#091510]'
                  }`}
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                  {inboxUnreadCount}
                </span>
              )}
            </button>
          )}

          <BusSourceFilterPopover
            currentGadget={record}
            installedGadgets={installedGadgets}
            pinnedSourceId={pinnedBusSourceGadgetId}
            theme={theme}
            actionBtnClasses={ghostSegmentBtn}
            onSelectSource={onSelectBusSource}
          />

          <button
            type="button"
            aria-label={dict.windowChrome.inspectBrain}
            aria-expanded={brainOpen}
            title={dict.windowChrome.inspectBrain}
            onClick={onToggleBrain}
            className={`inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition ${
              brainOpen
                ? isLight
                  ? 'bg-emerald-600/14 text-[#059669]'
                  : 'bg-emerald-500/18 text-emerald-200'
                : ghostSegmentBtn
            }`}
          >
            <Sliders size={12} strokeWidth={1.5} />
            <span className="hidden sm:inline">Brain</span>
          </button>

          <button
            type="button"
            data-testid={`window-pwa-btn-${record.slug}`}
            title="Open Standalone App (PWA)"
            aria-label="Open Standalone App (PWA)"
            onClick={onOpenPwa}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-[5px] transition ${ghostSegmentBtn}`}
          >
            <ExternalLink size={12} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            title={dict.windowChrome.shareLink}
            aria-label={dict.windowChrome.shareLink}
            onClick={onShare}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-[5px] transition ${ghostSegmentBtn}`}
          >
            <Share2 size={12} strokeWidth={1.5} />
          </button>
        </div>

        <div
          className={`flex items-center gap-0.5 border-l pl-1.5 ${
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
