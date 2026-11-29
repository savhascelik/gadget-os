import React, { useCallback, useRef, useState } from 'react';
import { Cpu } from 'lucide-react';
import {
  saveOfflinePwaGadgetCache,
  type DesktopGadgetRecord,
  type WindowLayoutState,
} from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import {
  GadgetSandboxHost,
  type GadgetSandboxHandle,
  type GadgetSandboxHostProps,
  type MeshEventMeta,
  type OsMeshBus,
  type ProducedGadgetOutput,
  type SandboxActivityState,
  type ToolRegistry,
} from '../runtime';
import { useGadgetInbox } from './hooks/useGadgetInbox';
import { useWindowDragResize } from './hooks/useWindowDragResize';
import { InspectBrainDrawer } from './InspectBrainDrawer';
import { ShareBanner, type ShareBannerInfo } from './window/ShareBanner';
import { WindowInboxDrawer } from './window/WindowInboxDrawer';
import { WindowTitleBar } from './window/WindowTitleBar';

export interface GadgetWindowProps {
  record: DesktopGadgetRecord;
  installedGadgets?: DesktopGadgetRecord[];
  pinnedBusSourceGadgetId?: string | null;
  isFocused: boolean;
  theme: OsThemeMode;
  cfg: FrontendEnv;
  dict: UiDictionary;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  onFocus: (id: string) => void;
  onUpdateWindow: (id: string, patch: Partial<WindowLayoutState>) => void;
  onChangePinnedBusSource?: (gadgetId: string, sourceGadgetId: string | null) => void;
  onRefineGadget: (record: DesktopGadgetRecord, prompt: string) => Promise<void>;
  onActivateVersion?: (record: DesktopGadgetRecord, version: number) => Promise<void>;
  onForkGadget?: (record: DesktopGadgetRecord) => Promise<void>;
  onShareGadget: (
    record: DesktopGadgetRecord
  ) => Promise<{ shareSlug: string; sharePath: string }>;
  onOpenPublishShareModal?: (record: DesktopGadgetRecord) => void;
  onTelemetryActivity?: (gadgetId: string, activity: SandboxActivityState) => void;
  onNavigateSharedPreview?: (slug: string) => void;
  onOpenStandalonePwa?: (slug: string) => void;
  onInboxDelivered?: (adaptedPayload: Record<string, unknown>, inboxMeta: MeshEventMeta) => void;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
}

export const GadgetWindow: React.FC<GadgetWindowProps> = ({
  record,
  installedGadgets = [],
  pinnedBusSourceGadgetId = null,
  isFocused,
  theme,
  cfg,
  dict,
  meshBus,
  toolRegistry,
  onFocus,
  onUpdateWindow,
  onChangePinnedBusSource,
  onRefineGadget,
  onActivateVersion,
  onForkGadget,
  onShareGadget,
  onOpenPublishShareModal,
  onTelemetryActivity,
  onNavigateSharedPreview,
  onOpenStandalonePwa,
  onInboxDelivered,
  nanoExecutor,
  masterExecutor,
}) => {
  const isLight = theme === 'light';
  const sandboxRef = useRef<GadgetSandboxHandle | null>(null);
  const [brainOpen, setBrainOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [activity, setActivity] = useState<SandboxActivityState>({ state: 'idle' });
  const [latestOutput, setLatestOutput] = useState<ProducedGadgetOutput | null>(null);
  const [shareInfo, setShareInfo] = useState<ShareBannerInfo | null>(null);

  const { windowState, spec } = record;
  const { handleTitleBarPointerDown, handleResizePointerDown } = useWindowDragResize({
    gadgetId: record.id,
    windowState,
    onFocus,
    onUpdateWindow,
  });

  const handleDeliverToSandbox = useCallback((adaptedData: Record<string, unknown>, meta: MeshEventMeta) => {
    sandboxRef.current?.deliverInboxPayload(adaptedData, meta);
  }, []);

  const inbox = useGadgetInbox({
    record,
    installedGadgets,
    meshBus,
    cfg,
    pinnedBusSourceGadgetId,
    latestProducedOutput: latestOutput,
    onDeliverToSandbox: handleDeliverToSandbox,
    nanoExecutor,
  });

  const handleActivity = useCallback(
    (next: SandboxActivityState) => {
      setActivity(next);
      onTelemetryActivity?.(record.id, next);
    },
    [onTelemetryActivity, record.id]
  );

  const handleOpenPwa = () => {
    saveOfflinePwaGadgetCache(record.slug, record);
    if (onOpenStandalonePwa) return onOpenStandalonePwa(record.slug);
    window.open(`${window.location.origin}/app/${encodeURIComponent(record.slug)}`, '_blank', 'noopener,noreferrer');
  };

  const handleShare = async () => {
    if (onOpenPublishShareModal) return onOpenPublishShareModal(record);
    const res = await onShareGadget(record);
    const origin = window.location.origin;
    const fullUrl = `${origin}/g/${res.shareSlug}`;
    const queryUrl = `${origin}/?shared=${res.shareSlug}`;
    try {
      await navigator?.clipboard?.writeText?.(fullUrl);
    } catch {
      // Ignore clipboard restriction in headless test browsers
    }
    setShareInfo({ shareSlug: res.shareSlug, fullUrl, queryUrl, copied: true });
  };

  const handleRefine = async (prompt: string) => {
    setIsRefining(true);
    try {
      await onRefineGadget(record, prompt);
    } finally {
      setIsRefining(false);
    }
  };

  if (!windowState.isOpen) return null;

  const windowStyle: React.CSSProperties = windowState.isMaximized
    ? {
        left: 10,
        top: 44,
        width: 'calc(100vw - 20px)',
        height: 'calc(100vh - 126px)',
        zIndex: windowState.zIndex,
        display: windowState.isMinimized ? 'none' : 'flex',
      }
    : {
        left: windowState.x,
        top: windowState.y,
        width: windowState.width,
        height: windowState.height,
        zIndex: windowState.zIndex,
        display: windowState.isMinimized ? 'none' : 'flex',
      };

  const windowFrameClasses = isLight
    ? isFocused
      ? 'border-slate-900/[0.15] bg-white/96 shadow-[0_24px_60px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.95)]'
      : 'border-slate-900/[0.09] bg-white/92 shadow-[0_12px_34px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)]'
    : isFocused
      ? 'border-white/[0.14] bg-[#12141A]/95 shadow-[0_24px_70px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.1)]'
      : 'border-white/[0.08] bg-[#12141A]/95 shadow-[0_14px_40px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)]';

  return (
    <article
      role="dialog"
      aria-label={record.title}
      data-testid={`gadget-window-${record.slug}`}
      data-theme={theme}
      onPointerDown={() => onFocus(record.id)}
      style={windowStyle}
      className={`os-gadget-window fixed flex-col overflow-hidden rounded-xl border backdrop-blur-2xl transition-shadow ${windowFrameClasses}`}
    >
      <WindowTitleBar
        record={record}
        installedGadgets={installedGadgets}
        pinnedBusSourceGadgetId={pinnedBusSourceGadgetId}
        theme={theme}
        dict={dict}
        activity={activity}
        brainOpen={brainOpen}
        onToggleBrain={() => setBrainOpen((prev) => !prev)}
        inboxOpen={inboxOpen}
        inboxUnreadCount={inbox.pendingCount}
        inboxAdaptingCount={inbox.adaptingCount}
        onToggleInbox={() => setInboxOpen((prev) => !prev)}
        onPointerDown={handleTitleBarPointerDown}
        onSelectBusSource={(src) => onChangePinnedBusSource?.(record.id, src)}
        onOpenPwa={handleOpenPwa}
        onShare={handleShare}
        onUpdateWindow={onUpdateWindow}
      />

      {shareInfo && (
        <ShareBanner
          shareInfo={shareInfo}
          theme={theme}
          onNavigateSharedPreview={onNavigateSharedPreview}
          onDismiss={() => setShareInfo(null)}
        />
      )}

      {inboxOpen && (
        <WindowInboxDrawer
          record={record}
          installedGadgets={installedGadgets}
          theme={theme}
          items={inbox.items}
          nowMs={inbox.nowMs}
          effectiveSchema={inbox.effectiveSchema}
          autoProcess={inbox.autoProcess}
          pendingCount={inbox.pendingCount}
          staleCount={inbox.staleCount}
          freshPendingCount={inbox.freshPendingCount}
          latestProducedOutput={latestOutput}
          autoForwardTargetId={inbox.autoForwardTargetId}
          lastSentReceipt={inbox.lastSentReceipt}
          onClose={() => setInboxOpen(false)}
          onToggleAutoProcess={inbox.setAutoProcess}
          onAcceptItem={inbox.acceptItem}
          onAcceptAll={inbox.acceptAll}
          onDismissItem={inbox.dismissItem}
          onDismissStale={inbox.dismissStale}
          onClearResolved={inbox.clearResolved}
          onChangeAutoForwardTarget={inbox.setAutoForwardTargetId}
          onSendLatestOutput={inbox.sendLatestOutput}
          onSendOutbox={inbox.sendOutboxMessage}
        />
      )}

      {brainOpen && (
        <InspectBrainDrawer
          gadget={spec}
          record={record}
          cfg={cfg}
          dict={dict}
          theme={theme}
          onClose={() => setBrainOpen(false)}
          onRefine={handleRefine}
          isRefining={isRefining}
          onActivateVersion={onActivateVersion ? (ver) => onActivateVersion(record, ver) : undefined}
          onForkGadget={onForkGadget ? () => onForkGadget(record) : undefined}
        />
      )}

      <div className="relative min-h-0 flex-1">
        <GadgetSandboxHost
          ref={sandboxRef}
          gadget={spec}
          theme={theme}
          meshBus={meshBus}
          toolRegistry={toolRegistry}
          pinnedBusSourceGadgetId={pinnedBusSourceGadgetId}
          interceptCrossGadgetBusToInbox
          onInboxDelivered={onInboxDelivered}
          onActivityChange={handleActivity}
          onOutputProduced={setLatestOutput}
          isAutoHealing={isRefining}
          onAutoHealRuntimeError={(errMsg) =>
            handleRefine(
              `Fix this runtime JavaScript error inside htmlCode while preserving all existing features and UI: ${errMsg}`
            )
          }
          nanoExecutor={nanoExecutor}
          masterExecutor={masterExecutor}
        />
      </div>

      {!windowState.isMaximized && (
        <div
          data-testid={`window-resize-${record.slug}`}
          onPointerDown={handleResizePointerDown}
          title="Resize window"
          className={`absolute bottom-0 right-0 z-20 flex h-4 w-4 cursor-nwse-resize items-end justify-end p-0.5 ${
            isLight ? 'text-slate-400 hover:text-slate-700' : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <Cpu size={8} className="opacity-0" />
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
            <path d="M7 1L1 7M7 4.5L4.5 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </article>
  );
};
