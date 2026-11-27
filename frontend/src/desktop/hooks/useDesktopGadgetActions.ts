import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  compileGadgetWithMaster,
  runGlobalCodeMode,
  type GlobalCodeModeResult,
} from '../../ai/hybridEngine';
import {
  backendClient,
  createDefaultWindowLayout,
  getOfflineGadgetVersions,
  type CommunityMetrics,
  type DesktopGadgetRecord,
} from '../../api/backendClient';
import type { FrontendEnv } from '../../config/env';
import type { OsMeshBus, ToolRegistry } from '../../runtime';

export function useDesktopGadgetActions(params: {
  effectiveCfg: FrontendEnv;
  gadgetsCount: number;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  topZRef: MutableRefObject<number>;
  setGadgets: Dispatch<SetStateAction<DesktopGadgetRecord[]>>;
  setFocusedGadgetId: Dispatch<SetStateAction<string | null>>;
  setMetrics: Dispatch<SetStateAction<CommunityMetrics>>;
}) {
  const {
    effectiveCfg,
    gadgetsCount,
    meshBus,
    toolRegistry,
    topZRef,
    setGadgets,
    setFocusedGadgetId,
    setMetrics,
  } = params;

  const handleCompileNewGadget = useCallback(
    async (userPrompt: string) => {
      const registeredTools = toolRegistry.listTools().map((t) => ({
        name: t.name,
        description: t.description,
      }));
      const compiled = await compileGadgetWithMaster(userPrompt, {
        registeredTools,
        cfg: effectiveCfg,
      });
      for (const globalTool of compiled.synthesizedGlobalTools) {
        toolRegistry.registerGlobalTool(globalTool);
      }

      topZRef.current += 1;
      const layout = createDefaultWindowLayout(compiled.gadget, gadgetsCount, true);
      layout.zIndex = topZRef.current;

      const persisted = await backendClient.createGadget(compiled.gadget, layout, true, userPrompt);
      setGadgets((prev) => [
        ...prev,
        {
          ...persisted,
          windowState: { ...persisted.windowState, isOpen: true, zIndex: layout.zIndex },
        },
      ]);
      setFocusedGadgetId(persisted.id);

      const comm = await backendClient.fetchCommunityMetrics();
      setMetrics((prev) => ({
        ...comm,
        cloudCompiles: Math.max(comm.cloudCompiles, prev.cloudCompiles + 1),
      }));
    },
    [effectiveCfg, gadgetsCount, setFocusedGadgetId, setGadgets, setMetrics, toolRegistry, topZRef]
  );

  const handleRefineGadget = useCallback(
    async (record: DesktopGadgetRecord, refinePrompt: string) => {
      const registeredTools = toolRegistry.listTools().map((t) => ({
        name: t.name,
        description: t.description,
      }));
      const priorTurns = [...getOfflineGadgetVersions(record)]
        .sort((a, b) => a.version - b.version)
        .filter((v) => Boolean(v.userPrompt?.trim()))
        .slice(-3);
      const contextualPrompt =
        priorTurns.length > 0
          ? [
              'RECENT STUDIO CONVERSATION HISTORY:',
              ...priorTurns.map((t) => `- v${t.version}: ${t.userPrompt}`),
              '',
              `NEW USER REQUEST FOR NEXT VERSION:\n${refinePrompt}`,
            ].join('\n')
          : refinePrompt;

      const compiled = await compileGadgetWithMaster(contextualPrompt, {
        currentGadget: record.spec,
        registeredTools,
        cfg: effectiveCfg,
      });
      for (const globalTool of compiled.synthesizedGlobalTools) {
        toolRegistry.registerGlobalTool(globalTool);
      }

      const updatedRecord = await backendClient.updateGadget(record, {
        spec: compiled.gadget,
        recordCompile: true,
        userPrompt: refinePrompt,
      });
      setGadgets((prev) => prev.map((g) => (g.id === record.id ? updatedRecord : g)));

      const comm = await backendClient.fetchCommunityMetrics();
      setMetrics((prev) => ({
        ...comm,
        cloudCompiles: Math.max(comm.cloudCompiles, prev.cloudCompiles + 1),
      }));
    },
    [effectiveCfg, setGadgets, setMetrics, toolRegistry]
  );

  const handleActivateGadgetVersion = useCallback(
    async (record: DesktopGadgetRecord, version: number) => {
      const res = await backendClient.activateGadgetVersion(record, version);
      setGadgets((prev) =>
        prev.map((g) => (g.id === record.id ? { ...res.gadget, windowState: g.windowState } : g))
      );
    },
    [setGadgets]
  );

  const handleForkOwnedGadget = useCallback(
    async (record: DesktopGadgetRecord) => {
      const forked = await backendClient.forkOwnedGadget(record);
      topZRef.current += 1;
      const opened: DesktopGadgetRecord = {
        ...forked,
        windowState: {
          ...forked.windowState,
          isOpen: true,
          isMinimized: false,
          zIndex: topZRef.current,
        },
      };
      setGadgets((prev) => [...prev.filter((g) => g.id !== opened.id), opened]);
      setFocusedGadgetId(opened.id);
    },
    [setFocusedGadgetId, setGadgets, topZRef]
  );

  const handleRunCodeMode = useCallback(
    async (command: string): Promise<GlobalCodeModeResult> => {
      const result = await runGlobalCodeMode(
        command,
        {
          searchTools: (q, lim) => toolRegistry.searchTools(q, lim),
          listTools: () => toolRegistry.listTools(),
          callTool: (name, args) => toolRegistry.callTool(name, args),
          emitBusEvent: (topic, payload) => meshBus.emit(topic, payload),
        },
        { cfg: effectiveCfg }
      );
      void backendClient
        .recordTelemetry({ eventType: 'master_escalation', latencyMs: result.latencyMs })
        .then((r) => setMetrics(r.metrics));
      return result;
    },
    [effectiveCfg, meshBus, setMetrics, toolRegistry]
  );

  const handleShareGadget = useCallback(
    async (record: DesktopGadgetRecord) => {
      const shared = await backendClient.shareGadget(record);
      setGadgets((prev) => prev.map((g) => (g.id === record.id ? shared.gadget : g)));
      return { shareSlug: shared.shareSlug, sharePath: shared.sharePath };
    },
    [setGadgets]
  );

  return {
    handleCompileNewGadget,
    handleRefineGadget,
    handleActivateGadgetVersion,
    handleForkOwnedGadget,
    handleRunCodeMode,
    handleShareGadget,
  };
}
