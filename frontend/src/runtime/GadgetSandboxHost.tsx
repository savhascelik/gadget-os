import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import type { GadgetSpec, InferenceExecutionResult, MasterTaskInput, NanoTaskInput } from '../ai/gadgetSpec';
import { env, type OsThemeMode } from '../config/env';
import { useNetworkOnlineStatus } from '../config/useNetworkOnlineStatus';
import { buildSandboxedGadgetSrcDoc, RPC_BRIDGE_CHANNEL, type GadgetRpcResponse } from './iframeDocument';
import { globalMeshBus, type MeshEventMeta, type OsMeshBus } from './meshBus';
import { type ProducedGadgetOutput, type SandboxActivityState } from './rpcDispatcher';
import { SandboxErrorBoundary } from './SandboxErrorBoundary';
import { buildIsolatedGadgetSandboxUrl, resolveIsolatedSandboxOrigin } from './sandboxOrigin';
import { SandboxRuntimeFaultBanner } from './SandboxRuntimeFaultBanner';
import { globalToolRegistry, type ToolRegistry } from './toolRegistry';
import { useSandboxRpcBridge } from './useSandboxRpcBridge';

export { dispatchGadgetRpcCall, type ProducedGadgetOutput, type SandboxActivityState } from './rpcDispatcher';

export interface GadgetSandboxHandle {
  deliverInboxPayload: (adaptedPayload: Record<string, unknown>, inboxMeta: MeshEventMeta) => void;
}

export interface GadgetSandboxHostProps {
  gadget: GadgetSpec;
  theme?: OsThemeMode;
  className?: string;
  sandboxOrigin?: string;
  meshBus?: OsMeshBus;
  toolRegistry?: ToolRegistry;
  instanceNonce?: string;
  pinnedBusSourceGadgetId?: string | null;
  interceptCrossGadgetBusToInbox?: boolean;
  onInboxDelivered?: (adaptedPayload: Record<string, unknown>, inboxMeta: MeshEventMeta) => void;
  onActivityChange?: (activity: SandboxActivityState) => void;
  onOutputProduced?: (output: ProducedGadgetOutput) => void;
  onRuntimeError?: (message: string) => void;
  onAutoHealRuntimeError?: (errorMessage: string) => Promise<void> | void;
  isAutoHealing?: boolean;
  nanoExecutor?: (g: GadgetSpec, taskId: string, input: NanoTaskInput) => Promise<InferenceExecutionResult>;
  masterExecutor?: (g: GadgetSpec, taskId: string, input: MasterTaskInput) => Promise<InferenceExecutionResult>;
}

export const GadgetSandboxHost = forwardRef<GadgetSandboxHandle, GadgetSandboxHostProps>(
  (
    {
      gadget,
      theme = 'dark',
      className,
      sandboxOrigin: explicitSandboxOrigin,
      meshBus = globalMeshBus,
      toolRegistry = globalToolRegistry,
      instanceNonce: explicitNonce,
      pinnedBusSourceGadgetId = null,
      interceptCrossGadgetBusToInbox = false,
      onInboxDelivered,
      onActivityChange,
      onOutputProduced,
      onRuntimeError,
      onAutoHealRuntimeError,
      isAutoHealing = false,
      nanoExecutor,
      masterExecutor,
    },
    ref
  ) => {
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const isOnline = useNetworkOnlineStatus();
    const [reloadSeed, setReloadSeed] = useState(0);
    const [runtimeBanner, setRuntimeBanner] = useState<string | null>(null);
    const [healingInternal, setHealingInternal] = useState(false);
    const [originFallback, setOriginFallback] = useState(false);
    const bootConfirmedNonceRef = useRef<string | null>(null);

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

    const isolatedOrigin = useMemo(
      () =>
        originFallback
          ? null
          : resolveIsolatedSandboxOrigin({
              configuredSandboxOrigin: explicitSandboxOrigin ?? env.sandboxOrigin,
              isOnline,
            }),
      [explicitSandboxOrigin, isOnline, originFallback]
    );

    const isolatedUrl = useMemo(
      () =>
        isolatedOrigin
          ? buildIsolatedGadgetSandboxUrl(
              isolatedOrigin,
              gadget.id,
              gadget.version,
              instanceNonce,
              initialThemeRef.current.theme
            )
          : null,
      [gadget.id, gadget.version, instanceNonce, isolatedOrigin]
    );

    const pushMountHtml = useCallback(
      (targetWin?: WindowProxy | null) => {
        if (!isolatedOrigin) return;
        const win = targetWin ?? iframeRef.current?.contentWindow;
        win?.postMessage(
          {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'host_to_gadget',
            instanceNonce,
            eventType: 'sandbox_mount_html',
            html: srcDoc,
          } satisfies GadgetRpcResponse,
          isolatedOrigin
        );
      },
      [instanceNonce, isolatedOrigin, srcDoc]
    );

    useEffect(() => {
      setOriginFallback(false);
    }, [gadget.id, gadget.version, reloadSeed, isOnline]);

    useEffect(() => {
      if (!isolatedUrl) return undefined;
      const expectedNonce = instanceNonce;
      const timer = setTimeout(() => {
        if (bootConfirmedNonceRef.current !== expectedNonce) setOriginFallback(true);
      }, 3000);
      return () => clearTimeout(timer);
    }, [instanceNonce, isolatedUrl]);

    useEffect(() => {
      setRuntimeBanner(null);
    }, [gadget.id, gadget.version, gadget.htmlCode]);

    const pinnedBusSourceRef = useRef<string | null>(pinnedBusSourceGadgetId);
    pinnedBusSourceRef.current = pinnedBusSourceGadgetId;
    const onInboxDeliveredRef = useRef(onInboxDelivered);
    onInboxDeliveredRef.current = onInboxDelivered;

    useImperativeHandle(
      ref,
      () => ({
        deliverInboxPayload: (adaptedPayload, inboxMeta) => {
          iframeRef.current?.contentWindow?.postMessage(
            {
              __osBridge: RPC_BRIDGE_CHANNEL,
              direction: 'host_to_gadget',
              instanceNonce,
              eventType: 'inbox_deliver',
              adaptedPayload,
              inboxMeta,
            } satisfies GadgetRpcResponse,
            '*'
          );
          onInboxDeliveredRef.current?.(adaptedPayload, inboxMeta);
        },
      }),
      [instanceNonce]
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

    useEffect(() => {
      const unsubscribeBus = meshBus.on('*', (payload, meta) => {
        if (meta.targetGadgetId && meta.targetGadgetId !== gadget.id && meta.targetGadgetId !== gadget.slug) {
          return;
        }
        const pinnedSource = pinnedBusSourceRef.current;
        if (pinnedSource && meta.sourceGadgetId && meta.sourceGadgetId !== pinnedSource) return;
        if (interceptCrossGadgetBusToInbox && meta.sourceGadgetId && meta.sourceGadgetId !== gadget.id) {
          return;
        }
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
    }, [gadget.id, gadget.slug, instanceNonce, interceptCrossGadgetBusToInbox, meshBus]);

    useSandboxRpcBridge({
      iframeRef,
      instanceNonce,
      gadget,
      meshBus,
      toolRegistry,
      onActivityChange,
      onOutputProduced,
      onRuntimeError,
      onShowRuntimeBanner: setRuntimeBanner,
      onSandboxBootReady: (win) => {
        bootConfirmedNonceRef.current = instanceNonce;
        pushMountHtml(win);
      },
      nanoExecutor,
      masterExecutor,
    });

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
        <div
          className={`relative flex h-full min-h-0 w-full flex-1 flex-col ${
            theme === 'light' ? 'bg-white' : 'bg-[#12141A]'
          }`}
        >
          {runtimeBanner && (
            <SandboxRuntimeFaultBanner
              message={runtimeBanner}
              theme={theme}
              canAutoHeal={Boolean(onAutoHealRuntimeError && isOnline)}
              busyHealing={busyHealing}
              onAutoHeal={() => void handleAutoHeal()}
              onDismiss={() => setRuntimeBanner(null)}
            />
          )}
          <iframe
            key={`${gadget.id}-${gadget.version}-${reloadSeed}-${isolatedUrl ? 'iso' : 'doc'}`}
            ref={iframeRef}
            title={gadget.title}
            data-theme={theme}
            data-sandbox-mode={isolatedUrl ? 'isolated-origin' : 'srcdoc'}
            sandbox={
              isolatedUrl
                ? 'allow-scripts allow-same-origin allow-forms allow-downloads allow-modals'
                : 'allow-scripts allow-forms allow-downloads'
            }
            allow="display-capture *; camera *; microphone *; clipboard-read *; clipboard-write *; autoplay *; fullscreen *"
            src={isolatedUrl ?? undefined}
            srcDoc={isolatedUrl ? undefined : srcDoc}
            onLoad={isolatedUrl ? () => pushMountHtml() : undefined}
            className={resolvedIframeClass}
          />
        </div>
      </SandboxErrorBoundary>
    );
  }
);
GadgetSandboxHost.displayName = 'GadgetSandboxHost';
