import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { FrontendEnv } from '../../config/env';
import {
  adaptIncomingPayloadToSchema,
  resolveEffectiveInboxSchema,
  type GadgetSandboxHostProps,
  type MeshEventMeta,
  type OsMeshBus,
  type ProducedGadgetOutput,
} from '../../runtime';
import {
  canonicalPayloadHash,
  INBOX_EXPIRE_AFTER_MS,
  isInboxItemStale,
  shouldAcceptIncomingBusMessage,
  upsertIncomingInboxMessage,
  type InboxItemStatus,
  type InboxMessageItem,
} from '../inboxLifecycle';

export type { InboxItemStatus, InboxMessageItem };

export interface OutboxSentReceipt {
  targetLabel: string;
  timestamp: number;
}

export interface UseGadgetInboxParams {
  record: DesktopGadgetRecord;
  installedGadgets?: DesktopGadgetRecord[];
  meshBus: OsMeshBus;
  cfg: FrontendEnv;
  pinnedBusSourceGadgetId?: string | null;
  latestProducedOutput?: ProducedGadgetOutput | null;
  onDeliverToSandbox: (adaptedData: Record<string, unknown>, meta: MeshEventMeta) => void;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
}

const AUTO_PROCESS_KEY = (id: string) => `gadgetos:inbox_autoprocess:${id}`;
const AUTO_FORWARD_KEY = (id: string) => `gadgetos:outbox_autoforward:${id}`;

function readStorageItem(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key)?.trim() || null : null;
  } catch {
    return null;
  }
}

function writeStorageItem(key: string, value: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function parseOutboxDraft(trimmed: string): unknown {
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return { text: trimmed };
    }
  }
  return { text: trimmed };
}

export function useGadgetInbox({
  record,
  installedGadgets = [],
  meshBus,
  cfg,
  pinnedBusSourceGadgetId = null,
  latestProducedOutput = null,
  onDeliverToSandbox,
  nanoExecutor,
}: UseGadgetInboxParams) {
  const [autoProcess, setAutoProcessState] = useState<boolean>(
    () => readStorageItem(AUTO_PROCESS_KEY(record.id)) === 'true'
  );
  const [autoForwardTargetId, setAutoForwardState] = useState<string | null>(() =>
    readStorageItem(AUTO_FORWARD_KEY(record.id))
  );
  const [items, setItems] = useState<InboxMessageItem[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lastSentReceipt, setLastSentReceipt] = useState<OutboxSentReceipt | null>(null);

  const itemsRef = useRef<InboxMessageItem[]>(items);
  const commitItems = useCallback((updater: (prev: InboxMessageItem[]) => InboxMessageItem[]) => {
    const next = updater(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
    return next;
  }, []);

  useEffect(() => {
    setAutoProcessState(readStorageItem(AUTO_PROCESS_KEY(record.id)) === 'true');
    setAutoForwardState(readStorageItem(AUTO_FORWARD_KEY(record.id)));
  }, [record.id]);

  const setAutoProcess = useCallback(
    (next: boolean) => {
      setAutoProcessState(next);
      writeStorageItem(AUTO_PROCESS_KEY(record.id), next ? 'true' : 'false');
    },
    [record.id]
  );

  const setAutoForwardTargetId = useCallback(
    (nextTargetId: string | null) => {
      const clean = nextTargetId?.trim() || null;
      setAutoForwardState(clean);
      writeStorageItem(AUTO_FORWARD_KEY(record.id), clean);
    },
    [record.id]
  );

  const effectiveSchema = useMemo(() => resolveEffectiveInboxSchema(record.spec), [record.spec]);
  const resolveTargetLabel = useCallback(
    (targetId: string | null, explicitLabel?: string): string => {
      if (explicitLabel?.trim()) return explicitLabel.trim();
      if (!targetId) return 'All Open Apps';
      return installedGadgets.find((g) => g.id === targetId || g.slug === targetId)?.title ?? targetId;
    },
    [installedGadgets]
  );

  const liveDeps = { record, cfg, autoProcess, autoForwardTargetId, pinnedBusSourceGadgetId, effectiveSchema, onDeliverToSandbox, nanoExecutor, resolveTargetLabel };
  const liveRef = useRef(liveDeps);
  liveRef.current = liveDeps;

  useEffect(() => {
    const interval = setInterval(() => {
      const tick = Date.now();
      setNowMs(tick);
      commitItems((prev) => prev.filter((it) => tick - it.timestamp <= INBOX_EXPIRE_AFTER_MS));
    }, 30_000);
    return () => clearInterval(interval);
  }, [commitItems]);

  const executeAdaptAndDeliver = useCallback(
    async (targetItem: InboxMessageItem) => {
      commitItems((prev) =>
        prev.map((it) => (it.id === targetItem.id ? { ...it, status: 'adapting', errorMessage: undefined } : it))
      );
      const { record: rec, cfg: envCfg, effectiveSchema: schema, onDeliverToSandbox: deliver, nanoExecutor: customNano } =
        liveRef.current;
      try {
        const adapted = await adaptIncomingPayloadToSchema(targetItem.rawPayload, schema, {
          cfg: envCfg,
          nanoRunner: customNano ? (task, input) => customNano(rec.spec, task.id, input) : undefined,
        });
        deliver(adapted.adaptedData, targetItem.meta);
        commitItems((prev) =>
          prev.map((it) =>
            it.id === targetItem.id
              ? { ...it, status: 'delivered', adaptedPayload: adapted.adaptedData, adaptationMode: adapted.mode, latencyMs: adapted.latencyMs }
              : it
          )
        );
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        commitItems((prev) => prev.map((it) => (it.id === targetItem.id ? { ...it, status: 'error', errorMessage } : it)));
      }
    },
    [commitItems]
  );

  useEffect(() => {
    return meshBus.on('*', (payload, meta) => {
      const { record: rec, pinnedBusSourceGadgetId: pinned, autoProcess: isAuto } = liveRef.current;
      if (!shouldAcceptIncomingBusMessage({ selfGadget: rec.spec, meta, pinnedBusSourceGadgetId: pinned, autoProcess: isAuto })) return;
      const currentNow = Date.now();
      const incoming: InboxMessageItem = {
        id: `inb_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        topic: meta.topic, rawPayload: payload, meta,
        status: isAuto ? 'adapting' : 'pending',
        senderTitle: meta.sourceTitle || meta.sourceSlug || 'External Gadget',
        senderSlug: meta.sourceSlug || 'gadget',
        timestamp: meta.timestamp || currentNow,
      };
      const upserted = upsertIncomingInboxMessage(itemsRef.current, incoming, { nowMs: currentNow });
      itemsRef.current = upserted.items;
      setItems(upserted.items);
      setNowMs(currentNow);
      if (upserted.shouldAutoTrigger) void executeAdaptAndDeliver(upserted.targetItem);
    });
  }, [executeAdaptAndDeliver, meshBus]);

  const emitPayloadFromSelf = useCallback(
    (topic: string, payload: unknown, targetGadgetId: string | null, explicitLabel?: string) => {
      const rec = liveRef.current.record;
      meshBus.emit(topic, payload, {
        sourceGadgetId: rec.id, sourceSlug: rec.slug, sourceTitle: rec.title, sourceVersion: rec.version,
        ...(targetGadgetId ? { targetGadgetId } : {}),
      });
      setLastSentReceipt({ targetLabel: liveRef.current.resolveTargetLabel(targetGadgetId, explicitLabel), timestamp: Date.now() });
    },
    [meshBus]
  );

  const lastSeenOutputSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (!latestProducedOutput) {
      lastSeenOutputSigRef.current = null;
      return;
    }
    const sig = `${latestProducedOutput.timestamp}::${canonicalPayloadHash(latestProducedOutput.payload)}`;
    if (lastSeenOutputSigRef.current === sig) return;
    lastSeenOutputSigRef.current = sig;
    if (liveRef.current.autoForwardTargetId) {
      emitPayloadFromSelf('outbox.result', latestProducedOutput.payload, liveRef.current.autoForwardTargetId);
    }
  }, [emitPayloadFromSelf, latestProducedOutput]);

  const acceptItem = useCallback(
    async (id: string) => {
      const found = itemsRef.current.find((it) => it.id === id);
      if (found && found.status !== 'adapting' && found.status !== 'delivered') await executeAdaptAndDeliver(found);
    },
    [executeAdaptAndDeliver]
  );

  const acceptAll = useCallback(async () => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    const fresh = itemsRef.current.filter((it) => (it.status === 'pending' && !isInboxItemStale(it, currentNow)) || it.status === 'error');
    for (const item of fresh) await executeAdaptAndDeliver(item);
  }, [executeAdaptAndDeliver]);

  const dismissItem = useCallback(
    (id: string) => commitItems((prev) => prev.map((it) => (it.id === id ? { ...it, status: 'dismissed' } : it))),
    [commitItems]
  );

  const dismissStale = useCallback(() => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    commitItems((prev) => prev.map((it) => (isInboxItemStale(it, currentNow) ? { ...it, status: 'dismissed' } : it)));
  }, [commitItems]);

  const clearResolved = useCallback(
    () => commitItems((prev) => prev.filter((it) => it.status === 'pending' || it.status === 'adapting')),
    [commitItems]
  );

  const sendLatestOutput = useCallback(
    (targetGadgetId: string | null, targetLabel?: string) => {
      if (latestProducedOutput) emitPayloadFromSelf('outbox.result', latestProducedOutput.payload, targetGadgetId, targetLabel);
    },
    [emitPayloadFromSelf, latestProducedOutput]
  );

  const sendOutboxMessage = useCallback(
    (rawInput: string, targetGadgetId: string | null, topic: string = 'inbox.message', targetLabel?: string) => {
      const trimmed = rawInput.trim();
      if (trimmed) emitPayloadFromSelf(topic, parseOutboxDraft(trimmed), targetGadgetId, targetLabel);
    },
    [emitPayloadFromSelf]
  );

  const pendingCount = items.filter((it) => it.status === 'pending').length;
  const staleCount = items.filter((it) => isInboxItemStale(it, nowMs)).length;
  const freshPendingCount = Math.max(0, pendingCount - staleCount);
  const adaptingCount = items.filter((it) => it.status === 'adapting').length;

  return {
    items, nowMs, effectiveSchema, autoProcess, setAutoProcess,
    pendingCount, staleCount, freshPendingCount, adaptingCount,
    acceptItem, acceptAll, dismissItem, dismissStale, clearResolved,
    autoForwardTargetId, setAutoForwardTargetId, lastSentReceipt,
    sendLatestOutput, sendOutboxMessage,
  };
}
