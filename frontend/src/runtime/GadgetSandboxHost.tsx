import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GadgetSpec, InferenceExecutionResult, MasterTaskInput, NanoTaskInput } from '../ai/gadgetSpec';
import type { OsThemeMode } from '../config/env';
import { useNetworkOnlineStatus } from '../config/useNetworkOnlineStatus';
import {
  buildSandboxedGadgetSrcDoc,
  RPC_BRIDGE_CHANNEL,
  type GadgetRpcRequest,
  type GadgetRpcResponse,
} from './iframeDocument';
import { globalMeshBus, type OsMeshBus } from './meshBus';
import { dispatchGadgetRpcCall, type SandboxActivityState } from './rpcDispatcher';
import { SandboxErrorBoundary } from './SandboxErrorBoundary';
import { globalToolRegistry, type ToolRegistry } from './toolRegistry';

export { dispatchGadgetRpcCall, type SandboxActivityState } from './rpcDispatcher';

export interface GadgetSandboxHostProps {
  gadget: GadgetSpec;
  theme?: OsThemeMode;
  className?: string;
  meshBus?: OsMeshBus;
  toolRegistry?: ToolRegistry;
  instanceNonce?: string;
  pinnedBusSourceGadgetId?: string | null;
  onActivityChange?: (activity: SandboxActivityState) => void;
  onRuntimeError?: (message: string) => void;
  onAutoHealRuntimeError?: (errorMessage: string) => Promise<void> | void;
  isAutoHealing?: boolean;
  nanoExecutor?: (g: GadgetSpec, taskId: string, input: NanoTaskInput) => Promise<InferenceExecutionResult>;
  masterExecutor?: (g: GadgetSpec, taskId: string, input: MasterTaskInput) => Promise<InferenceExecutionResult>;
}

export const GadgetSandboxHost: React.FC<GadgetSandboxHostProps> = ({
  gadget,
  theme = 'dark',
  className,
  meshBus = globalMeshBus,
  toolRegistry = globalToolRegistry,
  instanceNonce: explicitNonce,
  pinnedBusSourceGadgetId = null,
  onActivityChange,
  onRuntimeError,
  onAutoHealRuntimeError,
  isAutoHealing = false,
  nanoExecutor,
  masterExecutor,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const isOnline = useNetworkOnlineStatus();
  const [reloadSeed, setReloadSeed] = useState(0);
  const [runtimeBanner, setRuntimeBanner] = useState<string | null>(null);
  const [healingInternal, setHealingInternal] = useState(false);

  const mountSaltRef = useRef<string | null>(null);
  if (mountSaltRef.current === null) mountSaltRef.current = crypto.randomUUID().slice(0, 8);

  const instanceNonce = useMemo(
    () => explicitNonce ?? `nonce_${gadget.id}_${gadget.version}_${reloadSeed}_${mountSaltRef.current}`,
    [explicitNonce, gadget.id, gadget.version, reloadSeed]
  );

  const initialThemeRef = useRef<{ nonce: string; theme: OsThemeMode }>({ nonce: instanceNonce, theme });
  if (initialThemeRef.current.nonce !== instanceNonce) {
    initialThemeRef.current = { nonce: instanceNonce, theme };
  }

  const srcDoc = useMemo(
    () => buildSandboxedGadgetSrcDoc(gadget, instanceNonce, initialThemeRef.current.theme),
    [gadget, instanceNonce]
  );

  useEffect(() => {
    setRuntimeBanner(null);
  }, [gadget.id, gadget.version, gadget.htmlCode]);

  const pinnedBusSourceRef = useRef<string | null>(pinnedBusSourceGadgetId);
  pinnedBusSourceRef.current = pinnedBusSourceGadgetId;

  const liveDeps = {
    gadget,
    meshBus,
    toolRegistry,
    onActivityChange,
    onRuntimeError,
    nanoExecutor,
    masterExecutor,
  };
  const liveDepsRef = useRef(liveDeps);
  liveDepsRef.current = liveDeps;

  const handledRpcCacheRef = useRef(
    new Map<string, { ok: boolean; result?: unknown; error?: string }>()
  );

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'host_to_gadget',
        instanceNonce,
        eventType: 'theme_sync',
        theme,
      } satisfies GadgetRpcResponse,
      '*'
    );
  }, [instanceNonce, theme]);

  const pendingToolActions = useRef(
    new Map<string, { resolve: (val: unknown) => void; reject: (err: Error) => void }>()
  );

  useEffect(() => {
    toolRegistry.registerGadgetTools(gadget, (actionName, args) => {
      const targetWin = iframeRef.current?.contentWindow;
      if (!targetWin) {
        return Promise.reject(new Error(`Gadget "${gadget.title}" window is not mounted.`));
      }
      const requestId = `act_${crypto.randomUUID().slice(0, 8)}`;
      return new Promise((resolve, reject) => {
        pendingToolActions.current.set(requestId, { resolve, reject });
        targetWin.postMessage(
          {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'host_to_gadget',
            instanceNonce,
            requestId,
            eventType: 'tool_action',
            actionName,
            actionArgs: args,
          } satisfies GadgetRpcResponse,
          '*'
        );
      });
    });

    return () => {
      toolRegistry.unregisterGadgetTools(gadget.id);
      pendingToolActions.current.clear();
    };
  }, [gadget, instanceNonce, toolRegistry]);

  useEffect(() => {
    const unsubscribeBus = meshBus.on('*', (payload, meta) => {
      const pinnedSource = pinnedBusSourceRef.current;
      if (pinnedSource && meta.sourceGadgetId && meta.sourceGadgetId !== pinnedSource) return;
      iframeRef.current?.contentWindow?.postMessage(
        {
          __osBridge: RPC_BRIDGE_CHANNEL,
          direction: 'host_to_gadget',
          instanceNonce,
          eventType: 'bus_event',
          topic: meta.topic,
          payload,
          busMeta: meta,
        } satisfies GadgetRpcResponse,
        '*'
      );
    });
    return () => unsubscribeBus();
  }, [instanceNonce, meshBus]);

  useLayoutEffect(() => {
    handledRpcCacheRef.current.clear();
    const sendRpcReply = (
      target: WindowProxy | null | undefined,
      requestId: string,
      payload: { ok: boolean; result?: unknown; error?: string }
    ) => {
      target?.postMessage(
        {
          __osBridge: RPC_BRIDGE_CHANNEL,
          direction: 'host_to_gadget',
          instanceNonce,
          requestId,
          eventType: 'rpc_response',
          ...payload,
        } satisfies GadgetRpcResponse,
        '*'
      );
    };

    const handleMessage = async (event: MessageEvent) => {
      const data = event.data as GadgetRpcRequest | undefined;
      if (!data || data.__osBridge !== RPC_BRIDGE_CHANNEL || data.direction !== 'gadget_to_host') return;
      const currentDeps = liveDepsRef.current;
      if (data.instanceNonce !== instanceNonce || data.gadgetId !== currentDeps.gadget.id) return;

      const expectedSource = iframeRef.current?.contentWindow;
      if (expectedSource && event.source && event.source !== expectedSource) return;

      if (data.method === 'tools.call' && data.params?.__toolActionReply === true) {
        const pending = pendingToolActions.current.get(data.requestId);
        if (pending) {
          pendingToolActions.current.delete(data.requestId);
          if (data.params.ok) pending.resolve(data.params.result);
          else pending.reject(new Error(String(data.params.error ?? 'Tool action failed')));
        }
        return;
      }

      const replyTarget = (event.source as WindowProxy | null) ?? expectedSource;
      const cached = handledRpcCacheRef.current.get(data.requestId);
      if (cached) {
        if (data.method !== 'runtime.error') sendRpcReply(replyTarget, data.requestId, cached);
        return;
      }

      try {
        const result = await dispatchGadgetRpcCall(data, {
          gadget: currentDeps.gadget,
          meshBus: currentDeps.meshBus,
          toolRegistry: currentDeps.toolRegistry,
          onActivityChange: currentDeps.onActivityChange,
          onRuntimeError: (msg) => {
            setRuntimeBanner(msg);
            currentDeps.onRuntimeError?.(msg);
          },
          nanoExecutor: currentDeps.nanoExecutor,
          masterExecutor: currentDeps.masterExecutor,
        });
        handledRpcCacheRef.current.set(data.requestId, { ok: true, result });
        if (data.method !== 'runtime.error') sendRpcReply(replyTarget, data.requestId, { ok: true, result });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        handledRpcCacheRef.current.set(data.requestId, { ok: false, error: errorMessage });
        currentDeps.onActivityChange?.({ state: 'error', message: errorMessage });
        sendRpcReply(replyTarget, data.requestId, { ok: false, error: errorMessage });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [instanceNonce]);

  const busyHealing = isAutoHealing || healingInternal;
  const handleAutoHeal = async () => {
    if (!runtimeBanner || !onAutoHealRuntimeError || busyHealing) return;
    setHealingInternal(true);
    try {
      await onAutoHealRuntimeError(runtimeBanner);
      setRuntimeBanner(null);
    } catch {
      // Keep runtime banner visible if Cloud Master refine fails
    } finally {
      setHealingInternal(false);
    }
  };

  const resolvedIframeClass =
    className ??
    `block h-full w-full min-h-0 flex-1 border-0 ${theme === 'light' ? 'bg-white' : 'bg-[#12141A]'}`;

  return (
    <SandboxErrorBoundary onReset={() => setReloadSeed((s) => s + 1)}>
      <div className={`relative flex h-full min-h-0 w-full flex-1 flex-col ${theme === 'light' ? 'bg-white' : 'bg-[#12141A]'}`}>
        {runtimeBanner && (
          <div
            role="status"
            className={`flex items-center justify-between gap-2 border-b border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs ${
              theme === 'light' ? 'text-red-700' : 'text-red-200'
            }`}
          >
            <span className="min-w-0 flex-1 truncate font-mono">{runtimeBanner}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              {onAutoHealRuntimeError && isOnline && (
                <button
                  type="button"
                  data-testid="auto-heal-runtime-btn"
                  disabled={busyHealing}
                  onClick={() => void handleAutoHeal()}
                  className={`rounded border px-2.5 py-0.5 text-[11px] font-medium transition disabled:opacity-60 ${
                    theme === 'light'
                      ? 'border-amber-600/45 bg-amber-500/15 text-amber-900 hover:bg-amber-500/25'
                      : 'border-amber-400/45 bg-amber-500/18 text-amber-200 hover:bg-amber-500/28'
                  }`}
                >
                  {busyHealing ? 'Healing...' : 'Auto-Heal with Master'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setRuntimeBanner(null)}
                className="rounded border border-red-400/30 px-2 py-0.5 text-[11px] hover:bg-red-500/20"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        <iframe
          key={`${gadget.id}-${gadget.version}-${reloadSeed}`}
          ref={iframeRef}
          title={gadget.title}
          data-theme={theme}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className={resolvedIframeClass}
        />
      </div>
    </SandboxErrorBoundary>
  );
};
