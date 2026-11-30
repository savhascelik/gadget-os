import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isDirectChromeNanoAvailable,
  probeLocalNanoAvailability,
  warmupOnDeviceModel,
} from '../../ai/hybridEngine';
import {
  backendClient,
  isAuthenticatedSession,
  readOfflineMetrics,
  wrapDefaultGadgetsForDesktop,
  type CommunityMetrics,
  type DesktopGadgetRecord,
  type SessionState,
  type WindowLayoutState,
} from '../../api/backendClient';
import { isFirebaseConfigured, type FrontendEnv } from '../../config/env';
import { DEFAULT_GADGETS } from '../../gadgets';
import type { OsMeshBus, SandboxActivityState, ToolRegistry } from '../../runtime';
import type { NanoStatusKind } from '../MenuBar';
import { useDesktopGadgetActions } from './useDesktopGadgetActions';

export function useDesktopWorkspace(params: {
  effectiveCfg: FrontendEnv;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  onRequireSettings: () => void;
}) {
  const { effectiveCfg, meshBus, toolRegistry, onRequireSettings } = params;

  const [session, setSession] = useState<SessionState | null>(null);
  const [gadgets, setGadgets] = useState<DesktopGadgetRecord[]>(() =>
    wrapDefaultGadgetsForDesktop(DEFAULT_GADGETS)
  );
  const [focusedGadgetId, setFocusedGadgetId] = useState<string | null>(
    () => DEFAULT_GADGETS[0]?.id ?? null
  );
  const [metrics, setMetrics] = useState<CommunityMetrics>(() => readOfflineMetrics());
  const [pinnedBusSources, setPinnedBusSources] = useState<Record<string, string | null>>({});

  const [nanoStatus, setNanoStatus] = useState<NanoStatusKind>(() => {
    if (isDirectChromeNanoAvailable()) return 'ready';
    if (isFirebaseConfigured(effectiveCfg)) return 'fallback';
    return 'unconfigured';
  });
  const [warmupPercent, setWarmupPercent] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const avail = await probeLocalNanoAvailability();
      if (cancelled) return;
      if (avail === 'available') setNanoStatus('ready');
      else if (avail === 'downloadable' || avail === 'downloading') setNanoStatus('downloadable');
      else if (isFirebaseConfigured(effectiveCfg)) setNanoStatus('fallback');
      else setNanoStatus('unconfigured');
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveCfg]);

  useEffect(() => {
    for (const rec of gadgets) {
      toolRegistry.registerInstalledGadget(rec.spec, {
        bus: {
          emit: (topic, payload) =>
            meshBus.emit(topic, payload, {
              sourceGadgetId: rec.id,
              sourceSlug: rec.slug,
              sourceTitle: rec.title,
              sourceVersion: rec.version,
            }),
        },
        storage: {
          get: (key) => meshBus.getGadgetStorage(rec.id, key),
          set: (key, val) => meshBus.setGadgetStorage(rec.id, key, val),
        },
      });
    }
  }, [gadgets, meshBus, toolRegistry]);

  const userTouchedWindowsRef = useRef(new Set<string>());
  const topZRef = useRef(30);
  const persistLayoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusedGadgetIdRef = useRef<string | null>(focusedGadgetId);
  focusedGadgetIdRef.current = focusedGadgetId;

  useEffect(() => {
    let active = true;
    (async () => {
      const sess = await backendClient.initSession();
      if (!active) return;
      setSession((prev) =>
        prev && isAuthenticatedSession(prev) && !isAuthenticatedSession(sess) ? prev : sess
      );

      const loadedGadgets = await backendClient.loadDesktopGadgets(DEFAULT_GADGETS, sess.user.id);
      if (!active) return;
      setGadgets((prev) => {
        if (userTouchedWindowsRef.current.size === 0) return loadedGadgets;
        const prevMap = new Map(prev.map((p) => [p.id, p]));
        return loadedGadgets.map((loaded) =>
          userTouchedWindowsRef.current.has(loaded.id) && prevMap.has(loaded.id)
            ? { ...loaded, windowState: prevMap.get(loaded.id)!.windowState }
            : loaded
        );
      });

      if (userTouchedWindowsRef.current.size === 0) {
        const openTop = [...loadedGadgets]
          .filter((g) => g.windowState.isOpen && !g.windowState.isMinimized)
          .sort((a, b) => b.windowState.zIndex - a.windowState.zIndex)[0];
        if (openTop) setFocusedGadgetId(openTop.id);
      }

      const comm = await backendClient.fetchCommunityMetrics();
      if (active) setMetrics(comm);
    })();
    return () => {
      active = false;
    };
  }, []);

  const scheduleLayoutSave = useCallback(
    (nextRecords: DesktopGadgetRecord[], patchId: string, patch: Partial<WindowLayoutState>) => {
      if (persistLayoutTimerRef.current) clearTimeout(persistLayoutTimerRef.current);
      persistLayoutTimerRef.current = setTimeout(() => {
        void backendClient.saveDesktopLayout({ [patchId]: patch }, nextRecords);
      }, 350);
    },
    []
  );

  const focusGadgetWindow = useCallback((id: string) => {
    userTouchedWindowsRef.current.add(id);
    if (focusedGadgetIdRef.current === id) return;
    focusedGadgetIdRef.current = id;
    topZRef.current += 1;
    const nextZ = topZRef.current;
    setFocusedGadgetId(id);
    setGadgets((prev) =>
      prev.map((g) => (g.id === id ? { ...g, windowState: { ...g.windowState, zIndex: nextZ } } : g))
    );
  }, []);

  const openOrToggleGadget = useCallback(
    (id: string) => {
      userTouchedWindowsRef.current.add(id);
      topZRef.current += 1;
      const nextZ = topZRef.current;
      setFocusedGadgetId(id);
      setGadgets((prev) => {
        const next = prev.map((g) =>
          g.id === id
            ? { ...g, windowState: { ...g.windowState, isOpen: true, isMinimized: false, zIndex: nextZ } }
            : g
        );
        scheduleLayoutSave(next, id, { isOpen: true, isMinimized: false, zIndex: nextZ });
        return next;
      });
    },
    [scheduleLayoutSave]
  );

  const updateGadgetWindow = useCallback(
    (id: string, patch: Partial<WindowLayoutState>) => {
      userTouchedWindowsRef.current.add(id);
      setGadgets((prev) => {
        const next = prev.map((g) =>
          g.id === id ? { ...g, windowState: { ...g.windowState, ...patch } } : g
        );
        scheduleLayoutSave(next, id, patch);
        return next;
      });
    },
    [scheduleLayoutSave]
  );

  const setPinnedBusSource = useCallback((gadgetId: string, sourceId: string | null) => {
    setPinnedBusSources((prev) => ({ ...prev, [gadgetId]: sourceId }));
  }, []);

  const handleWarmup = useCallback(async () => {
    setNanoStatus('warming');
    setWarmupPercent(12);
    const res = await warmupOnDeviceModel((pct) => setWarmupPercent(pct), effectiveCfg);
    if (res.ready) setNanoStatus('ready');
    else if (isFirebaseConfigured(effectiveCfg)) setNanoStatus('fallback');
    else {
      setNanoStatus('unconfigured');
      onRequireSettings();
    }
  }, [effectiveCfg, onRequireSettings]);

  const handleTelemetryActivity = useCallback((gadgetId: string, activity: SandboxActivityState) => {
    if (activity.state !== 'completed') return;
    const eventType =
      activity.source === 'on_device'
        ? 'on_device_run'
        : activity.source === 'in_cloud_fallback'
          ? 'cloud_fallback'
          : 'master_escalation';

    void backendClient
      .recordTelemetry({ eventType, latencyMs: activity.latencyMs, gadgetId })
      .then((res) => {
        setMetrics(res.metrics);
        if (res.quota) setSession((prev) => (prev ? { ...prev, quota: res.quota! } : prev));
      });
  }, []);

  const acceptForkedGadget = useCallback((forked: DesktopGadgetRecord) => {
    topZRef.current += 1;
    const opened: DesktopGadgetRecord = {
      ...forked,
      windowState: { ...forked.windowState, isOpen: true, isMinimized: false, zIndex: topZRef.current },
    };
    setGadgets((prev) => [...prev.filter((g) => g.id !== opened.id), opened]);
    setFocusedGadgetId(opened.id);
  }, []);

  const replaceGadgetRecord = useCallback(
    (previousId: string, updated: DesktopGadgetRecord) => {
      setGadgets((prev) =>
        prev.map((g) =>
          g.id === previousId || g.id === updated.id
            ? { ...updated, windowState: g.windowState }
            : g
        )
      );
      setFocusedGadgetId((curr) => (curr === previousId ? updated.id : curr));
    },
    []
  );

  const reloadDesktopForUser = useCallback(async (userId: string) => {
    const loaded = await backendClient.loadDesktopGadgets(DEFAULT_GADGETS, userId);
    setGadgets(loaded);
  }, []);

  const actions = useDesktopGadgetActions({
    effectiveCfg,
    gadgetsCount: gadgets.length,
    meshBus,
    toolRegistry,
    topZRef,
    setGadgets,
    setFocusedGadgetId,
    setMetrics,
  });

  return {
    session,
    setSession,
    gadgets,
    focusedGadgetId,
    metrics,
    nanoStatus,
    warmupPercent,
    pinnedBusSources,
    setPinnedBusSource,
    focusGadgetWindow,
    openOrToggleGadget,
    updateGadgetWindow,
    handleWarmup,
    handleTelemetryActivity,
    acceptForkedGadget,
    replaceGadgetRecord,
    reloadDesktopForUser,
    ...actions,
  };
}
