import type { GadgetSpec } from '../ai/gadgetSpec';
import type { InboxAdaptationMode, MeshEventMeta } from '../runtime';

export const INBOX_BURST_COALESCE_MS = 2_000;
export const INBOX_STALE_AFTER_MS = 5 * 60 * 1000;
export const INBOX_EXPIRE_AFTER_MS = 30 * 60 * 1000;
export const INBOX_MAX_ITEMS = 25;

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
  payloadHash?: string;
  repeatCount?: number;
  coalescedCount?: number;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeForHash(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value === undefined ? '__undefined__' : value;
  }
  if (Array.isArray(value)) return value.map(normalizeForHash);
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    if (obj[key] !== undefined) sorted[key] = normalizeForHash(obj[key]);
  }
  return sorted;
}

export function canonicalPayloadHash(payload: unknown): string {
  return JSON.stringify(normalizeForHash(payload));
}

export function buildInboxDedupeKey(
  sourceGadgetId: string | undefined,
  senderSlug: string,
  topic: string,
  payload: unknown
): string {
  return `${sourceGadgetId || senderSlug}::${topic}::${canonicalPayloadHash(payload)}`;
}

export function doesGadgetListenToTopic(htmlCode: string, topic: string): boolean {
  if (!htmlCode) return false;
  if (/\bos\.inbox\.onReceive\s*\(/.test(htmlCode)) return true;
  if (/\bos\.bus\.on\s*\(\s*['"`]\*['"`]/.test(htmlCode)) return true;
  if (!topic) return false;
  return new RegExp(`\\bos\\.bus\\.on\\s*\\(\\s*['"\`]${escapeRegExp(topic)}['"\`]`).test(htmlCode);
}

export function shouldAcceptIncomingBusMessage(params: {
  selfGadget: Pick<GadgetSpec, 'id' | 'slug' | 'inboxSchema' | 'htmlCode'>;
  meta: MeshEventMeta;
  pinnedBusSourceGadgetId?: string | null;
  autoProcess?: boolean;
}): boolean {
  const { selfGadget, meta, pinnedBusSourceGadgetId = null, autoProcess = false } = params;
  if (!meta.sourceGadgetId || meta.sourceGadgetId === selfGadget.id) return false;
  if (meta.targetGadgetId) {
    return meta.targetGadgetId === selfGadget.id || meta.targetGadgetId === selfGadget.slug;
  }
  if (pinnedBusSourceGadgetId) return meta.sourceGadgetId === pinnedBusSourceGadgetId;
  if (meta.topic === 'inbox.message' || autoProcess) return true;
  return Boolean(selfGadget.inboxSchema?.length) || doesGadgetListenToTopic(selfGadget.htmlCode, meta.topic);
}

export interface UpsertInboxOptions {
  nowMs?: number;
  burstWindowMs?: number;
  expireAfterMs?: number;
  maxItems?: number;
}

export interface UpsertInboxResult {
  items: InboxMessageItem[];
  shouldAutoTrigger: boolean;
  targetItem: InboxMessageItem;
}

export function upsertIncomingInboxMessage(
  existing: InboxMessageItem[],
  incoming: InboxMessageItem,
  options: UpsertInboxOptions = {}
): UpsertInboxResult {
  const nowMs = options.nowMs ?? incoming.timestamp;
  const burstWindowMs = options.burstWindowMs ?? INBOX_BURST_COALESCE_MS;
  const expireAfterMs = options.expireAfterMs ?? INBOX_EXPIRE_AFTER_MS;
  const maxItems = options.maxItems ?? INBOX_MAX_ITEMS;

  const pruned = existing.filter((item) => nowMs - item.timestamp <= expireAfterMs);
  const payloadHash = buildInboxDedupeKey(
    incoming.meta.sourceGadgetId,
    incoming.senderSlug,
    incoming.topic,
    incoming.rawPayload
  );

  const dupIdx = pruned.findIndex((prev) => {
    const prevHash =
      prev.payloadHash ??
      buildInboxDedupeKey(prev.meta.sourceGadgetId, prev.senderSlug, prev.topic, prev.rawPayload);
    return prevHash === payloadHash;
  });

  if (dupIdx !== -1) {
    const prev = pruned[dupIdx];
    const rest = pruned.filter((_, idx) => idx !== dupIdx);
    const repeatCount = (prev.repeatCount ?? 1) + 1;
    if (prev.status === 'delivered' || prev.status === 'adapting') {
      const updated: InboxMessageItem = { ...prev, meta: incoming.meta, timestamp: incoming.timestamp, payloadHash, repeatCount };
      return { items: [updated, ...rest].slice(0, maxItems), shouldAutoTrigger: false, targetItem: updated };
    }
    const updated: InboxMessageItem = {
      ...prev,
      rawPayload: incoming.rawPayload,
      meta: incoming.meta,
      status: incoming.status,
      errorMessage: undefined,
      timestamp: incoming.timestamp,
      payloadHash,
      repeatCount,
    };
    return { items: [updated, ...rest].slice(0, maxItems), shouldAutoTrigger: updated.status === 'adapting', targetItem: updated };
  }

  if (!incoming.meta.targetGadgetId && incoming.topic !== 'inbox.message') {
    const burstIdx = pruned.findIndex(
      (prev) =>
        prev.status === 'pending' &&
        prev.meta.sourceGadgetId === incoming.meta.sourceGadgetId &&
        prev.topic === incoming.topic &&
        Math.abs(incoming.timestamp - prev.timestamp) <= burstWindowMs
    );
    if (burstIdx !== -1) {
      const prev = pruned[burstIdx];
      const rest = pruned.filter((_, idx) => idx !== burstIdx);
      const updated: InboxMessageItem = {
        ...prev,
        rawPayload: incoming.rawPayload,
        meta: incoming.meta,
        status: incoming.status,
        timestamp: incoming.timestamp,
        payloadHash,
        coalescedCount: (prev.coalescedCount ?? 1) + 1,
      };
      return { items: [updated, ...rest].slice(0, maxItems), shouldAutoTrigger: updated.status === 'adapting', targetItem: updated };
    }
  }

  const fresh: InboxMessageItem = {
    ...incoming,
    payloadHash,
    repeatCount: incoming.repeatCount ?? 1,
    coalescedCount: incoming.coalescedCount ?? 1,
  };
  return { items: [fresh, ...pruned].slice(0, maxItems), shouldAutoTrigger: fresh.status === 'adapting', targetItem: fresh };
}

export function isInboxItemStale(
  item: Pick<InboxMessageItem, 'status' | 'timestamp'>,
  nowMs: number,
  staleAfterMs: number = INBOX_STALE_AFTER_MS
): boolean {
  return item.status === 'pending' && nowMs - item.timestamp >= staleAfterMs;
}

export function formatRelativeMessageAge(timestampMs: number, nowMs: number): string {
  const deltaSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (deltaSec < 45) return 'Just now';
  const mins = Math.max(1, Math.floor(deltaSec / 60));
  return mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`;
}

function summarizeValue(val: unknown): string {
  if (val === null || val === undefined) return 'null';
  if (Array.isArray(val)) return val.length === 1 ? '1 entry' : `${val.length} entries`;
  if (typeof val === 'object') {
    const count = Object.keys(val as Record<string, unknown>).length;
    return count === 1 ? '1 field' : `${count} fields`;
  }
  const text = String(val).replace(/\s+/g, ' ').trim();
  return text.length > 64 ? `${text.slice(0, 61)}...` : text;
}

export function formatHumanPayloadPreview(payload: unknown): string {
  if (payload === null || payload === undefined) return 'Empty payload';
  if (typeof payload === 'string') {
    const clean = payload.replace(/\s+/g, ' ').trim();
    return !clean ? 'Empty payload' : clean.length > 135 ? `${clean.slice(0, 132)}...` : clean;
  }
  if (typeof payload !== 'object') return String(payload);
  if (Array.isArray(payload)) return payload.length === 1 ? '1 entry' : `${payload.length} entries`;
  const entries = Object.entries(payload as Record<string, unknown>).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return 'Empty payload';
  const joined = entries.map(([k, v]) => `${k}: ${summarizeValue(v)}`).join(' · ');
  return joined.length > 135 ? `${joined.slice(0, 132)}...` : joined;
}
