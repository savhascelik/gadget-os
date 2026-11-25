import { useEffect, useLayoutEffect, useRef } from 'react';
import type {
  GadgetSpec,
  InferenceExecutionResult,
  MasterTaskInput,
  NanoTaskInput,
} from '../ai/gadgetSpec';
import {
  RPC_BRIDGE_CHANNEL,
  type GadgetRpcRequest,
  type GadgetRpcResponse,
} from './iframeDocument';
import type { OsMeshBus } from './meshBus';
import {
  dispatchGadgetRpcCall,
  type ProducedGadgetOutput,
  type SandboxActivityState,
} from './rpcDispatcher';
import type { ToolRegistry } from './toolRegistry';

export interface UseSandboxRpcBridgeParams {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  instanceNonce: string;
  gadget: GadgetSpec;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  onActivityChange?: (activity: SandboxActivityState) => void;
  onOutputProduced?: (output: ProducedGadgetOutput) => void;
  onRuntimeError?: (message: string) => void;
  onShowRuntimeBanner: (message: string) => void;
  onSandboxBootReady?: (target: WindowProxy | null) => void;
  nanoExecutor?: (g: GadgetSpec, taskId: string, input: NanoTaskInput) => Promise<InferenceExecutionResult>;
  masterExecutor?: (g: GadgetSpec, taskId: string, input: MasterTaskInput) => Promise<InferenceExecutionResult>;
}

export function useSandboxRpcBridge({
  iframeRef,
  instanceNonce,
  gadget,
  meshBus,
  toolRegistry,
  onActivityChange,
  onOutputProduced,
  onRuntimeError,
  onShowRuntimeBanner,
  onSandboxBootReady,
  nanoExecutor,
  masterExecutor,
}: UseSandboxRpcBridgeParams): void {
  const liveDeps = {
    gadget,
    meshBus,
    toolRegistry,
    onActivityChange,
    onOutputProduced,
    onRuntimeError,
    onShowRuntimeBanner,
    onSandboxBootReady,
    nanoExecutor,
    masterExecutor,
  };
  const liveDepsRef = useRef(liveDeps);
  liveDepsRef.current = liveDeps;

  const handledRpcCacheRef = useRef(
    new Map<string, { ok: boolean; result?: unknown; error?: string }>()
  );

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
  }, [gadget, iframeRef, instanceNonce, toolRegistry]);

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

      if (data.method === 'sandbox.ready') {
        currentDeps.onSandboxBootReady?.((event.source as WindowProxy | null) ?? expectedSource ?? null);
        return;
      }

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
          onOutputProduced: currentDeps.onOutputProduced,
          onRuntimeError: (msg) => {
            currentDeps.onShowRuntimeBanner(msg);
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
  }, [iframeRef, instanceNonce]);
}
