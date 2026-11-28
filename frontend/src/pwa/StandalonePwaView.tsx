import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { isDirectChromeNanoAvailable, probeLocalNanoAvailability } from '../ai/hybridEngine';
import {
  backendClient,
  readOfflineGadgets,
  readOfflinePwaGadgetCache,
  wrapDefaultGadgetsForDesktop,
  type DesktopGadgetRecord,
} from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import {
  NanoFlagsGuideModal,
  useGlobalNanoGuideListener,
} from '../desktop/menubar/NanoFlagsGuideModal';
import { useGadgetInbox } from '../desktop/hooks/useGadgetInbox';
import { WindowInboxDrawer } from '../desktop/window/WindowInboxDrawer';
import { DEFAULT_GADGETS, findDefaultGadgetBySlugOrId } from '../gadgets';
import type { UiDictionary } from '../i18n/en';
import {
  GadgetSandboxHost,
  globalMeshBus,
  globalToolRegistry,
  type GadgetSandboxHandle,
  type GadgetSandboxHostProps,
  type MeshEventMeta,
  type OsMeshBus,
  type ProducedGadgetOutput,
  type SandboxActivityState,
  type ToolRegistry,
} from '../runtime';
import { StandalonePwaHeader } from './StandalonePwaHeader';
import { usePwaInstallPrompt } from './usePwaInstallPrompt';

export interface StandalonePwaViewProps {
  slug: string;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  cfg: FrontendEnv;
  dict: UiDictionary;
  meshBus?: OsMeshBus;
  toolRegistry?: ToolRegistry;
  onOpenStudio: () => void;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
}

function resolveInitialLocalRecord(slug: string): DesktopGadgetRecord | null {
  const pwaCached = readOfflinePwaGadgetCache(slug);
  if (pwaCached) return pwaCached;

  const desktopCached = readOfflineGadgets() ?? [];
  const matchDesktop = desktopCached.find(
    (g) => g.slug === slug || g.shareSlug === slug || g.id === slug
  );
  if (matchDesktop) return matchDesktop;

  const matchDefault = findDefaultGadgetBySlugOrId(slug);
  if (matchDefault) {
    return wrapDefaultGadgetsForDesktop([matchDefault], 'system')[0] ?? null;
  }
  return null;
}

export const StandalonePwaView: React.FC<StandalonePwaViewProps> = ({
  slug,
  theme,
  onToggleTheme,
  cfg,
  dict,
  meshBus = globalMeshBus,
  toolRegistry = globalToolRegistry,
  onOpenStudio,
  nanoExecutor,
  masterExecutor,
}) => {
  const isLight = theme === 'light';
  const sandboxRef = useRef<GadgetSandboxHandle | null>(null);
  const initialRecord = useMemo(() => resolveInitialLocalRecord(slug), [slug]);
  const [record, setRecord] = useState<DesktopGadgetRecord | null>(initialRecord);
  const [loading, setLoading] = useState<boolean>(!initialRecord);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [nanoGuideOpen, setNanoGuideOpen] = useState(false);
  useGlobalNanoGuideListener(() => setNanoGuideOpen(true));
  const [activity, setActivity] = useState<SandboxActivityState>({ state: 'idle' });
  const [latestOutput, setLatestOutput] = useState<ProducedGadgetOutput | null>(null);
  const [localNanoReady, setLocalNanoReady] = useState<boolean>(() =>
    isDirectChromeNanoAvailable()
  );

  const pwaInstall = usePwaInstallPrompt(slug);
  const installedList = useMemo(() => readOfflineGadgets() ?? [], [record]);
  const fallbackInboxRecord = useMemo(
    () => record ?? wrapDefaultGadgetsForDesktop([DEFAULT_GADGETS[0]], 'system')[0],
    [record]
  );
  const handleDeliverToSandbox = useCallback((adaptedData: Record<string, unknown>, meta: MeshEventMeta) => {
    sandboxRef.current?.deliverInboxPayload(adaptedData, meta);
  }, []);
  const inbox = useGadgetInbox({
    record: fallbackInboxRecord,
    installedGadgets: installedList,
    meshBus,
    cfg,
    latestProducedOutput: latestOutput,
    onDeliverToSandbox: handleDeliverToSandbox,
    nanoExecutor,
  });

  useEffect(() => {
    let active = true;
    const syncLocal = resolveInitialLocalRecord(slug);
    if (syncLocal) {
      setRecord(syncLocal);
      setLoading(false);
    } else {
      setLoading(true);
    }

    backendClient
      .fetchPwaGadgetSpec(slug, DEFAULT_GADGETS)
      .then((fetched) => {
        if (!active) return;
        if (fetched) setRecord(fetched);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const needsVision = useMemo(
    () => Boolean(record?.spec.nanoTasks.some((t) => t.modality === 'image_and_text')),
    [record]
  );

  useEffect(() => {
    let cancelled = false;
    probeLocalNanoAvailability({ needsVision })
      .then((avail) => { if (!cancelled) setLocalNanoReady(avail === 'available' || avail === 'downloadable'); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [needsVision]);

  useEffect(() => {
    if (record && typeof document !== 'undefined') document.title = `${record.title} — ${dict.brand.name}`;
  }, [dict.brand.name, record]);

  useEffect(() => {
    if (!record) return;
    toolRegistry.registerInstalledGadget(record.spec, {
      bus: {
        emit: (topic, payload) =>
          meshBus.emit(topic, payload, {
            sourceGadgetId: record.id,
            sourceSlug: record.slug,
            sourceTitle: record.title,
            sourceVersion: record.version,
          }),
      },
      storage: {
        get: (key) => meshBus.getGadgetStorage(record.id, key),
        set: (key, val) => meshBus.setGadgetStorage(record.id, key, val),
      },
    });
  }, [meshBus, record, toolRegistry]);

  const effectiveLocalReady =
    localNanoReady && !(activity.state === 'completed' && activity.source !== 'on_device');
  const hybridBadgeLabel =
    activity.state === 'completed'
      ? activity.source === 'on_device'
        ? `On-Device · gemini-nano ($0.00) · ${activity.latencyMs}ms`
        : `${activity.modelUsed ?? cfg.fallbackModel} · ${activity.latencyMs}ms`
      : localNanoReady
        ? 'On-Device · gemini-nano ($0.00)'
        : needsVision && isDirectChromeNanoAvailable()
          ? 'Enable Chrome Vision Flag'
          : `Cloud Fallback · ${cfg.fallbackModel}`;

  if (loading) {
    return (
      <div
        data-testid="standalone-pwa-loading"
        data-theme={theme}
        className={`flex h-screen w-screen items-center justify-center gap-2 text-xs ${
          isLight ? 'bg-white text-[#475569]' : 'bg-[#0B0D11] text-zinc-400'
        }`}
      >
        <Loader2 size={15} strokeWidth={1.5} className="animate-spin text-emerald-400" />
        <span>Booting standalone Gadget app...</span>
      </div>
    );
  }

  if (!record) {
    return (
      <div
        data-testid="standalone-pwa-not-found"
        data-theme={theme}
        className={`flex h-screen w-screen flex-col items-center justify-center gap-3 p-6 text-center ${
          isLight ? 'bg-[#F4F5F8] text-[#0F172A]' : 'bg-[#0B0D11] text-zinc-100'
        }`}
      >
        <h1 className="text-sm font-semibold">Standalone Gadget App Not Found</h1>
        <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
          No compiled Gadget matched &ldquo;{slug}&rdquo;.
        </p>
        <button
          type="button"
          onClick={onOpenStudio}
          className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
        >
          Open {dict.brand.name} Studio
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="standalone-pwa-view"
      data-theme={theme}
      className={`flex h-screen w-screen flex-col overflow-hidden ${
        isLight ? 'bg-white text-[#0F172A]' : 'bg-[#0B0D11] text-zinc-100'
      }`}
    >
      <StandalonePwaHeader
        record={record}
        theme={theme}
        dict={dict}
        localNanoReady={effectiveLocalReady}
        hybridBadgeLabel={hybridBadgeLabel}
        pwaInstall={pwaInstall}
        inboxOpen={inboxOpen}
        inboxUnreadCount={inbox.pendingCount}
        onToggleInbox={
          (record.spec.inboxSchema?.length ?? 0) > 0 || inbox.pendingCount > 0 || inboxOpen
            ? () => setInboxOpen((prev) => !prev)
            : undefined
        }
        onToggleTheme={onToggleTheme}
        onOpenStudio={onOpenStudio}
      />

      {inboxOpen && (
        <WindowInboxDrawer
          record={record}
          installedGadgets={installedList}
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
          overlayMode="viewport"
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

      <main className="relative min-h-0 flex-1">
        <GadgetSandboxHost
          ref={sandboxRef}
          gadget={record.spec}
          theme={theme}
          meshBus={meshBus}
          toolRegistry={toolRegistry}
          interceptCrossGadgetBusToInbox
          onActivityChange={setActivity}
          onOutputProduced={setLatestOutput}
          nanoExecutor={nanoExecutor}
          masterExecutor={masterExecutor}
        />
      </main>
      <NanoFlagsGuideModal
        open={nanoGuideOpen}
        onClose={() => setNanoGuideOpen(false)}
        theme={theme}
      />
    </div>
  );
};
