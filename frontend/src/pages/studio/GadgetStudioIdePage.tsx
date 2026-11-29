import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import {
  backendClient,
  saveOfflinePwaGadgetCache,
  type DesktopGadgetRecord,
  type GadgetVersionSnapshot,
  type SessionState,
} from '../../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../../config/env';
import { ArchitectChatPanel } from '../../desktop/brain/ArchitectChatPanel';
import { ArchitectureColumns } from '../../desktop/brain/ArchitectureColumns';
import { VersionTimelineBar } from '../../desktop/brain/VersionTimelineBar';
import type { GadgetStudioTab } from '../../desktop/osRouting';
import { DEFAULT_GADGETS, findDefaultGadgetBySlugOrId } from '../../gadgets';
import type { UiDictionary } from '../../i18n/en';
import { GadgetSandboxHost, type GadgetSandboxHostProps, type OsMeshBus, type SandboxActivityState, type ToolRegistry } from '../../runtime';
import { GadgetStudioChatDock } from './GadgetStudioChatDock';
import { GadgetStudioCodeTab } from './GadgetStudioCodeTab';
import { GadgetStudioHeader, type StudioViewportWidth } from './GadgetStudioHeader';

export interface GadgetStudioIdePageProps {
  slugOrId: string;
  initialTab?: GadgetStudioTab;
  gadgets: DesktopGadgetRecord[];
  session: SessionState | null;
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
  onBackToDesktop: () => void;
  onOpenShare: (gadgetId: string) => void;
  onOpenPwa: (slug: string) => void;
  onRefineGadget: (record: DesktopGadgetRecord, prompt: string) => Promise<void>;
  onActivateVersion: (record: DesktopGadgetRecord, version: number) => Promise<void>;
  onForkGadget: (record: DesktopGadgetRecord) => Promise<unknown>;
  onTelemetryActivity?: (gadgetId: string, activity: SandboxActivityState) => void;
}

export const GadgetStudioIdePage: React.FC<GadgetStudioIdePageProps> = ({
  slugOrId,
  initialTab = 'preview',
  gadgets,
  session,
  cfg,
  dict,
  theme,
  onToggleTheme,
  meshBus,
  toolRegistry,
  nanoExecutor,
  masterExecutor,
  onBackToDesktop,
  onOpenShare,
  onOpenPwa,
  onRefineGadget,
  onActivateVersion,
  onForkGadget,
  onTelemetryActivity,
}) => {
  const isLight = theme === 'light';
  const [activeTab, setActiveTab] = useState<GadgetStudioTab>(initialTab);
  const [viewport, setViewport] = useState<StudioViewportWidth>('fluid');
  const [chatDockedToBottom, setChatDockedToBottom] = useState(false);
  const [versions, setVersions] = useState<GadgetVersionSnapshot[]>([]);
  const [isRefining, setIsRefining] = useState(false);
  const [isSwitchingVersion, setIsSwitchingVersion] = useState(false);
  const [isForking, setIsForking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activity, setActivity] = useState<SandboxActivityState>({ state: 'idle' });
  const [remoteSpec, setRemoteSpec] = useState<GadgetSpec | null>(null);

  useEffect(() => setActiveTab(initialTab), [initialTab, slugOrId]);

  const lowerTarget = slugOrId.toLowerCase();
  const record = useMemo(
    () =>
      gadgets.find(
        (g) => g.id === slugOrId || g.slug.toLowerCase() === lowerTarget || g.storeSlug?.toLowerCase() === lowerTarget
      ) ?? null,
    [gadgets, lowerTarget, slugOrId]
  );

  const fallbackSpec = useMemo(() => findDefaultGadgetBySlugOrId(slugOrId) ?? null, [slugOrId]);

  useEffect(() => {
    if (record || fallbackSpec) return;
    let active = true;
    backendClient
      .getSharedGadget(slugOrId, DEFAULT_GADGETS)
      .then((res) => { if (active && res) setRemoteSpec(res.gadget.spec); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [fallbackSpec, record, slugOrId]);

  const gadget = record?.spec ?? fallbackSpec ?? remoteSpec;
  const recordRef = useRef(record);
  recordRef.current = record;
  const recordId = record?.id ?? null;
  const recordVersion = record?.version ?? gadget?.version ?? 1;

  useEffect(() => {
    const curr = recordRef.current;
    if (!curr || !recordId) return;
    let active = true;
    backendClient
      .fetchGadgetVersions(curr)
      .then((list) => { if (active) setVersions(list); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [recordId, recordVersion]);

  if (!gadget) {
    return (
      <div
        data-theme={theme}
        className={`flex min-h-screen flex-col items-center justify-center gap-3 p-6 ${isLight ? 'bg-[#F8FAFC] text-[#0F172A]' : 'bg-[#0B0D11] text-zinc-100'}`}
      >
        <h1 className="text-sm font-semibold">Application Not Found</h1>
        <button type="button" onClick={onBackToDesktop} className="rounded-lg border border-emerald-500/40 px-3.5 py-1.5 text-xs">
          Return to Multi-Window Studio
        </button>
      </div>
    );
  }

  const handleRefine = async (promptText: string) => {
    if (!record || !promptText.trim() || isRefining) return;
    setIsRefining(true);
    setActionError(null);
    try {
      await onRefineGadget(record, promptText.trim());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      setIsRefining(false);
    }
  };

  const handleSelectVersion = async (ver: number) => {
    if (!record || isSwitchingVersion) return;
    setIsSwitchingVersion(true);
    setActionError(null);
    try {
      await onActivateVersion(record, ver);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSwitchingVersion(false);
    }
  };

  const handleFork = async () => {
    if (!record || isForking) return;
    setIsForking(true);
    setActionError(null);
    try {
      await onForkGadget(record);
      onBackToDesktop();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsForking(false);
    }
  };

  return (
    <div
      data-testid={`brain-drawer-${gadget.slug}`}
      data-theme={theme}
      className={`flex h-screen w-screen flex-col overflow-hidden ${isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#090A0D] text-zinc-100'}`}
    >
      <GadgetStudioHeader
        gadget={gadget}
        record={record}
        currentUserId={session?.user.id}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        viewport={viewport}
        onSelectViewport={setViewport}
        chatDockedToBottom={chatDockedToBottom}
        onToggleChatLayout={() => setChatDockedToBottom((v) => !v)}
        activity={activity}
        theme={theme}
        onToggleTheme={onToggleTheme}
        dict={dict}
        onBackToDesktop={onBackToDesktop}
        onOpenShare={record ? () => onOpenShare(record.id) : undefined}
        onOpenPwa={() => {
          if (record) saveOfflinePwaGadgetCache(record.slug, record);
          onOpenPwa(record?.storeSlug || gadget.slug);
        }}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {record && (
            <div className="shrink-0 px-4 pt-3">
              <VersionTimelineBar
                currentVersion={gadget.version}
                versions={versions}
                theme={theme}
                isSwitchingVersion={isSwitchingVersion}
                isForking={isForking}
                onSelectVersion={handleSelectVersion}
                onForkGadget={handleFork}
              />
              {actionError && <p role="alert" className="mb-2 font-mono text-[11px] text-red-500">{actionError}</p>}
            </div>
          )}

          <div className={activeTab === 'preview' ? 'flex min-h-0 flex-1 items-stretch justify-center overflow-auto px-4 pb-4' : 'hidden'}>
            <div
              style={viewport === 'fluid' ? undefined : { width: `${viewport}px`, maxWidth: '100%' }}
              className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border shadow-xl ${
                isLight ? 'border-slate-900/[0.11] bg-white' : 'border-white/[0.1] bg-[#12141A]'
              }`}
            >
              <GadgetSandboxHost
                gadget={gadget}
                theme={theme}
                meshBus={meshBus}
                toolRegistry={toolRegistry}
                onActivityChange={(next) => {
                  setActivity(next);
                  if (record) onTelemetryActivity?.(record.id, next);
                }}
                isAutoHealing={isRefining}
                onAutoHealRuntimeError={
                  record
                    ? (errMsg) => void handleRefine(`Fix this runtime JavaScript error inside htmlCode while preserving all existing features and UI: ${errMsg}`)
                    : undefined
                }
                nanoExecutor={nanoExecutor}
                masterExecutor={masterExecutor}
              />
            </div>
          </div>

          {activeTab === 'brain' && (
            <div data-testid="studio-brain-columns-stage" className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
              <ArchitectureColumns gadget={gadget} cfg={cfg} theme={theme} />
            </div>
          )}

          {activeTab === 'code' && <GadgetStudioCodeTab gadget={gadget} theme={theme} />}
        </div>

        {record && !chatDockedToBottom && (
          <aside
            aria-label="Architect Studio Chat Column"
            className={`flex w-full shrink-0 flex-col border-l p-3 lg:w-[390px] xl:w-[420px] ${
              isLight ? 'border-slate-900/[0.08] bg-slate-50/90' : 'border-white/[0.08] bg-[#0D1016]'
            }`}
          >
            <ArchitectChatPanel
              gadget={gadget}
              versions={versions}
              theme={theme}
              dict={dict}
              onRefine={handleRefine}
              isRefining={isRefining}
              isSwitchingVersion={isSwitchingVersion}
              onSelectVersion={handleSelectVersion}
            />
          </aside>
        )}
      </div>

      {record && chatDockedToBottom && (
        <GadgetStudioChatDock
          version={gadget.version}
          isRefining={isRefining}
          theme={theme}
          dict={dict}
          onExpandSidebar={() => setChatDockedToBottom(false)}
          onSubmitPrompt={handleRefine}
        />
      )}
    </div>
  );
};
