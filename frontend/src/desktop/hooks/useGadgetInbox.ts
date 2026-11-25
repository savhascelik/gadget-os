import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { FrontendEnv } from '../../config/env';
import {
  adaptIncomingPayloadToSchema,
  resolveEffectiveInboxSchema,
  type GadgetSandboxHostProps,
  type InboxAdaptationMode,
  type MeshEventMeta,
  type OsMeshBus,
} from '../../runtime';

export type InboxItemStatus = 'pending' | 'adapting' | 'delivered' | 'dismissed' | 'error';

export interface InboxMessageItem {
  id: string;
  topic: string;
  rawPayload: unknown;
  meta: MeshEventMeta;
  adaptedPayload?: Record<string, unknown>;
  adaptationMode?: InboxAdaptationMode;
  latencyMs?: number;
  status: InboxItemStatus;
  senderTitle: string;
  senderSlug: string;
  timestamp: number;
  errorMessage?: string;
}

export interface UseGadgetInboxParams {
  record: DesktopGadgetRecord;
  meshBus: OsMeshBus;
  cfg: FrontendEnv;
  pinnedBusSourceGadgetId?: string | null;
  onDeliverToSandbox: (adaptedData: Record<string, unknown>, meta: MeshEventMeta) => void;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
}

function autoProcessKey(gadgetId: string): string {
  return `gadgetos:inbox_autoprocess:${gadgetId}`;
}

function readPersistedAutoProcess(gadgetId: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(autoProcessKey(gadgetId)) === 'true';
  } catch {
    return false;
  }
}

export function useGadgetInbox({
  record,
  meshBus,
  cfg,
  pinnedBusSourceGadgetId = null,
  onDeliverToSandbox,
  nanoExecutor,
}: UseGadgetInboxParams) {
  const [autoProcess, setAutoProcessState] = useState<boolean>(() => readPersistedAutoProcess(record.id));
  const [items, setItems] = useState<InboxMessageItem[]>([]);

  useEffect(() => {
    setAutoProcessState(readPersistedAutoProcess(record.id));
  }, [record.id]);

  const setAutoProcess = useCallback(
    (next: boolean) => {
      setAutoProcessState(next);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(autoProcessKey(record.id), next ? 'true' : 'false');
        }
      } catch {
        // Ignore storage write restrictions
      }
    },
    [record.id]
  );

  const effectiveSchema = useMemo(() => resolveEffectiveInboxSchema(record.spec), [record.spec]);

  const liveRef = useRef({
    record,
    cfg,
    autoProcess,
    pinnedBusSourceGadgetId,
    effectiveSchema,
    onDeliverToSandbox,
    nanoExecutor,
  });
  liveRef.current = {
    record,
    cfg,
    autoProcess,
    pinnedBusSourceGadgetId,
    effectiveSchema,
    onDeliverToSandbox,
    nanoExecutor,
  };

  const executeAdaptAndDeliver = useCallback(async (targetItem: InboxMessageItem) => {
    setItems((prev) =>
      prev.map((it) => (it.id === targetItem.id ? { ...it, status: 'adapting', errorMessage: undefined } : it))
    );

    const { record: rec, cfg: envCfg, effectiveSchema: schema, onDeliverToSandbox: deliver, nanoExecutor: customNano } =
      liveRef.current;

    try {
      const adapted = await adaptIncomingPayloadToSchema(targetItem.rawPayload, schema, {
        cfg: envCfg,
        nanoRunner: customNano
          ? (task, input) => customNano(rec.spec, task.id, input)
          : undefined,
      });

      deliver(adapted.adaptedData, targetItem.meta);

      setItems((prev) =>
        prev.map((it) =>
          it.id === targetItem.id
            ? {
                ...it,
                status: 'delivered',
                adaptedPayload: adapted.adaptedData,
                adaptationMode: adapted.mode,
                latencyMs: adapted.latencyMs,
              }
            : it
        )
      );
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setItems((prev) =>
        prev.map((it) => (it.id === targetItem.id ? { ...it, status: 'error', errorMessage } : it))
      );
    }
  }, []);

  useEffect(() => {
    const unsubscribe = meshBus.on('*', (payload, meta) => {
      const { record: rec, pinnedBusSourceGadgetId: pinned, autoProcess: isAuto } = liveRef.current;
      if (!meta.sourceGadgetId || meta.sourceGadgetId === rec.id) return;
      if (meta.targetGadgetId && meta.targetGadgetId !== rec.id && meta.targetGadgetId !== rec.slug) {
        return;
      }
      if (pinned && meta.sourceGadgetId !== pinned) return;

      const newItem: InboxMessageItem = {
        id: `inb_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        topic: meta.topic,
        rawPayload: payload,
        meta,
        status: isAuto ? 'adapting' : 'pending',
        senderTitle: meta.sourceTitle || meta.sourceSlug || 'External Gadget',
        senderSlug: meta.sourceSlug || 'gadget',
        timestamp: meta.timestamp || Date.now(),
      };

      setItems((prev) => [newItem, ...prev].slice(0, 30));
      if (isAuto) {
        void executeAdaptAndDeliver(newItem);
      }
    });

    return () => unsubscribe();
  }, [executeAdaptAndDeliver, meshBus]);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const acceptItem = useCallback(
    async (id: string) => {
      const found = itemsRef.current.find((it) => it.id === id);
      if (!found || found.status === 'adapting' || found.status === 'delivered') return;
      await executeAdaptAndDeliver(found);
    },
    [executeAdaptAndDeliver]
  );

  const acceptAll = useCallback(async () => {
    const pendingList = itemsRef.current.filter((it) => it.status === 'pending' || it.status === 'error');
    for (const item of pendingList) {
      await executeAdaptAndDeliver(item);
    }
  }, [executeAdaptAndDeliver]);

  const dismissItem = useCallback((id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status: 'dismissed' } : it)));
  }, []);

  const clearResolved = useCallback(() => {
    setItems((prev) => prev.filter((it) => it.status === 'pending' || it.status === 'adapting'));
  }, []);

  const sendOutboxMessage = useCallback(
    (rawInput: string, targetGadgetId: string | null, topic: string = 'inbox.message') => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;
      let payload: unknown = { text: trimmed };
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          payload = JSON.parse(trimmed);
        } catch {
          payload = { text: trimmed };
        }
      }
      meshBus.emit(topic, payload, {
        sourceGadgetId: record.id,
        sourceSlug: record.slug,
        sourceTitle: record.title,
        sourceVersion: record.version,
        ...(targetGadgetId ? { targetGadgetId } : {}),
      });
    },
    [meshBus, record.id, record.slug, record.title, record.version]
  );

  const pendingCount = items.filter((it) => it.status === 'pending').length;
  const adaptingCount = items.filter((it) => it.status === 'adapting').length;

  return {
    items,
    effectiveSchema,
    autoProcess,
    setAutoProcess,
    pendingCount,
    adaptingCount,
    acceptItem,
    acceptAll,
    dismissItem,
    clearResolved,
    sendOutboxMessage,
  };
}
