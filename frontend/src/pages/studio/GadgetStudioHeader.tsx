import React from 'react';
import {
  ArrowLeft,
  Code2,
  Cpu,
  Eye,
  ExternalLink,
  Globe,
  Link2,
  Monitor,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Share2,
  Smartphone,
  Sun,
  Tablet,
} from 'lucide-react';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import { GadgetIcon } from '../../desktop/GadgetIcon';
import { resolveGadgetOwnershipMeta, resolveGadgetVisibilityMeta } from '../../desktop/gadgetOwnershipMeta';
import { WindowExecutionPill } from '../../desktop/window/WindowExecutionPill';
import type { GadgetStudioTab } from '../../desktop/osRouting';
import type { UiDictionary } from '../../i18n/en';
import type { SandboxActivityState } from '../../runtime';

export type StudioViewportWidth = 'fluid' | 820 | 390;

export interface GadgetStudioHeaderProps {
  gadget: GadgetSpec;
  record?: DesktopGadgetRecord | null;
  currentUserId?: string | null;
  activeTab: GadgetStudioTab;
  onSelectTab: (tab: GadgetStudioTab) => void;
  viewport: StudioViewportWidth;
  onSelectViewport: (vp: StudioViewportWidth) => void;
  chatDockedToBottom: boolean;
  onToggleChatLayout: () => void;
  activity: SandboxActivityState;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  dict: UiDictionary;
  onBackToDesktop: () => void;
  onOpenShare?: () => void;
  onOpenPwa: () => void;
}

export const GadgetStudioHeader: React.FC<GadgetStudioHeaderProps> = ({
  gadget,
  record,
  currentUserId,
  activeTab,
  onSelectTab,
  viewport,
  onSelectViewport,
  chatDockedToBottom,
  onToggleChatLayout,
  activity,
  theme,
  onToggleTheme,
  dict,
  onBackToDesktop,
  onOpenShare,
  onOpenPwa,
}) => {
  const isLight = theme === 'light';
  const ownership = record ? resolveGadgetOwnershipMeta(record, currentUserId) : null;
  const vis = record ? resolveGadgetVisibilityMeta(record) : null;

  const btnCls = isLight
    ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
    : 'border-white/10 bg-[#151821] text-zinc-200 hover:bg-white/[0.08]';

  const tabs: Array<{ id: GadgetStudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'preview', label: 'Live Preview', icon: <Eye size={12.5} strokeWidth={1.6} /> },
    { id: 'brain', label: 'Hybrid Brain (3-Tier)', icon: <Cpu size={12.5} strokeWidth={1.6} /> },
    { id: 'code', label: 'Source & Linter', icon: <Code2 size={12.5} strokeWidth={1.6} /> },
  ];

  return (
    <header
      data-testid="gadget-studio-header"
      className={`flex flex-wrap items-center justify-between gap-2.5 border-b px-3.5 py-2 select-none ${
        isLight ? 'border-slate-900/[0.09] bg-white' : 'border-white/[0.08] bg-[#12141A]'
      }`}
    >
      {/* Left: Back to Desktop + App Title + Ownership/Visibility Badges */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          data-testid="studio-back-desktop-btn"
          onClick={onBackToDesktop}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${btnCls}`}
        >
          <ArrowLeft size={13} strokeWidth={1.6} />
          <span>Desktop</span>
        </button>

        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
            isLight ? 'border-slate-900/10 bg-slate-50 text-[#059669]' : 'border-emerald-500/30 bg-[#0E1117] text-emerald-300'
          }`}
        >
          <GadgetIcon name={gadget.iconName} size={15} strokeWidth={1.5} />
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-xs font-semibold tracking-tight sm:text-[13px]">{gadget.title}</h1>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                isLight ? 'border-emerald-600/35 bg-emerald-50 text-[#059669]' : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              v{gadget.version}
            </span>
            {ownership && (
              <span className="hidden rounded border border-current/15 px-1.5 py-0.5 font-mono text-[10px] opacity-75 xl:inline">
                {ownership.shortLabel}
              </span>
            )}
            {vis && vis.kind === 'public_store' && (
              <span className="hidden items-center gap-1 rounded border border-sky-400/35 bg-sky-400/12 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 xl:inline-flex">
                <Globe size={9.5} strokeWidth={1.6} />
                <span>Public</span>
              </span>
            )}
            {vis && vis.kind === 'unlisted' && (
              <span className="hidden items-center gap-1 rounded border border-amber-400/35 bg-amber-400/12 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 xl:inline-flex">
                <Link2 size={9.5} strokeWidth={1.6} />
                <span>Shared</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Center: Mode Tabs (Preview | Hybrid Brain | Source) */}
      <div
        role="tablist"
        aria-label="Studio Workspace Views"
        className={`flex items-center rounded-xl border p-0.5 text-xs ${
          isLight ? 'border-slate-900/[0.09] bg-slate-100/90' : 'border-white/[0.08] bg-[#0B0D11]'
        }`}
      >
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`studio-tab-${t.id}`}
              onClick={() => onSelectTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition ${
                active
                  ? isLight
                    ? 'bg-white text-[#065F46] shadow-xs'
                    : 'bg-emerald-500/18 text-emerald-200'
                  : isLight
                    ? 'text-[#475569] hover:text-[#0F172A]'
                    : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Viewport Switcher + Telemetry + Share/PWA + Chat Dock Toggle */}
      <div className="flex items-center gap-1.5">
        {activeTab === 'preview' && (
          <div
            className={`hidden items-center rounded-lg border p-0.5 md:flex ${
              isLight ? 'border-slate-900/10 bg-slate-100' : 'border-white/[0.08] bg-[#0B0D11]'
            }`}
          >
            {(
              [
                { vp: 'fluid', title: 'Desktop Fluid', icon: <Monitor size={12} strokeWidth={1.5} /> },
                { vp: 820, title: 'Tablet 820px', icon: <Tablet size={12} strokeWidth={1.5} /> },
                { vp: 390, title: 'Mobile 390px', icon: <Smartphone size={12} strokeWidth={1.5} /> },
              ] as Array<{ vp: StudioViewportWidth; title: string; icon: React.ReactNode }>
            ).map((item) => (
              <button
                key={String(item.vp)}
                type="button"
                title={item.title}
                data-testid={`studio-viewport-${item.vp}`}
                onClick={() => onSelectViewport(item.vp)}
                className={`rounded-md p-1.5 transition ${
                  viewport === item.vp
                    ? isLight ? 'bg-white text-[#0F172A] shadow-xs' : 'bg-[#1C202B] text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {item.icon}
              </button>
            ))}
          </div>
        )}

        <WindowExecutionPill activity={activity} theme={theme} dict={dict} />

        {onOpenShare && (
          <button
            type="button"
            onClick={onOpenShare}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${btnCls}`}
          >
            <Share2 size={12} strokeWidth={1.5} />
            <span className="hidden sm:inline">Share</span>
          </button>
        )}

        <button
          type="button"
          title="Open Standalone PWA"
          onClick={onOpenPwa}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${btnCls}`}
        >
          <ExternalLink size={12.5} strokeWidth={1.5} />
        </button>

        <button
          type="button"
          data-testid="theme-toggle-btn"
          aria-label={isLight ? dict.menuBar.switchToDark : dict.menuBar.switchToLight}
          onClick={onToggleTheme}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${btnCls}`}
        >
          {isLight ? <Moon size={13} strokeWidth={1.5} /> : <Sun size={13} strokeWidth={1.5} />}
        </button>

        <button
          type="button"
          data-testid="studio-toggle-chat-dock-btn"
          title={chatDockedToBottom ? 'Expand Right Chat Sidebar' : 'Collapse Chat into Bottom Dock'}
          onClick={onToggleChatLayout}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            !chatDockedToBottom
              ? isLight
                ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46]'
                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
              : btnCls
          }`}
        >
          {chatDockedToBottom ? <PanelRightOpen size={13} strokeWidth={1.5} /> : <PanelRightClose size={13} strokeWidth={1.5} />}
          <span className="hidden lg:inline">{chatDockedToBottom ? 'Chat Sidebar' : 'Dock Chat'}</span>
        </button>
      </div>
    </header>
  );
};
