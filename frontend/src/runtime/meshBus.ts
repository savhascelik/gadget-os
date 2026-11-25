export const OS_MESH_CHANNEL_NAME = 'os_mesh_bus';

export interface MeshSenderProvenance {
  sourceGadgetId?: string;
  sourceSlug?: string;
  sourceTitle?: string;
  sourceVersion?: number;
  targetGadgetId?: string;
}

export interface MeshEventMeta extends MeshSenderProvenance {
  topic: string;
  timestamp: number;
}

export interface MeshEnvelope extends MeshSenderProvenance {
  kind: 'bus_event' | 'storage_sync';
  senderInstanceId: string;
  topic?: string;
  payload?: unknown;
  gadgetId?: string;
  storageKey?: string;
  storageValue?: unknown;
  timestamp: number;
}

export type MeshEventHandler = (payload: unknown, meta: MeshEventMeta) => void;
export type StorageSyncHandler = (
  gadgetId: string,
  key: string,
  value: unknown
) => void;

export class OsMeshBus {
  public readonly instanceId: string;
  private readonly channelName: string;
  private channel: BroadcastChannel | null = null;
  private readonly topicListeners = new Map<string, Set<MeshEventHandler>>();
  private readonly wildcardListeners = new Set<MeshEventHandler>();
  private readonly storageListeners = new Set<StorageSyncHandler>();
  private readonly fallbackMemoryVault = new Map<string, string>();

  constructor(channelName: string = OS_MESH_CHANNEL_NAME) {
    this.instanceId = `mesh_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    this.channelName = channelName;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(this.channelName);
      this.channel.onmessage = (event: MessageEvent<MeshEnvelope>) => {
        const msg = event.data;
        if (!msg || msg.senderInstanceId === this.instanceId) return;
        this.dispatchIncoming(msg);
      };
    }
  }

  private dispatchIncoming(msg: MeshEnvelope): void {
    if (msg.kind === 'bus_event' && msg.topic) {
      const meta: MeshEventMeta = {
        topic: msg.topic,
        timestamp: msg.timestamp,
        ...(msg.sourceGadgetId ? { sourceGadgetId: msg.sourceGadgetId } : {}),
        ...(msg.sourceSlug ? { sourceSlug: msg.sourceSlug } : {}),
        ...(msg.sourceTitle ? { sourceTitle: msg.sourceTitle } : {}),
        ...(typeof msg.sourceVersion === 'number' ? { sourceVersion: msg.sourceVersion } : {}),
        ...(msg.targetGadgetId ? { targetGadgetId: msg.targetGadgetId } : {}),
      };
      const handlers = this.topicListeners.get(msg.topic);
      if (handlers) {
        for (const fn of handlers) {
          fn(msg.payload, meta);
        }
      }
      for (const fn of this.wildcardListeners) {
        fn(msg.payload, meta);
      }
    } else if (msg.kind === 'storage_sync' && msg.gadgetId && msg.storageKey) {
      const storageId = this.vaultKey(msg.gadgetId, msg.storageKey);
      this.fallbackMemoryVault.set(storageId, JSON.stringify(msg.storageValue));
      for (const fn of this.storageListeners) {
        fn(msg.gadgetId, msg.storageKey, msg.storageValue);
      }
    }
  }

  public emit(topic: string, payload: unknown, senderMeta?: MeshSenderProvenance): void {
    const envelope: MeshEnvelope = {
      kind: 'bus_event',
      senderInstanceId: this.instanceId,
      topic,
      payload,
      timestamp: Date.now(),
      ...(senderMeta?.sourceGadgetId ? { sourceGadgetId: senderMeta.sourceGadgetId } : {}),
      ...(senderMeta?.sourceSlug ? { sourceSlug: senderMeta.sourceSlug } : {}),
      ...(senderMeta?.sourceTitle ? { sourceTitle: senderMeta.sourceTitle } : {}),
      ...(typeof senderMeta?.sourceVersion === 'number'
        ? { sourceVersion: senderMeta.sourceVersion }
        : {}),
      ...(senderMeta?.targetGadgetId ? { targetGadgetId: senderMeta.targetGadgetId } : {}),
    };
    this.dispatchIncoming(envelope);
    this.channel?.postMessage(envelope);
  }

  public on(topic: string, handler: MeshEventHandler): () => void {
    if (topic === '*') {
      this.wildcardListeners.add(handler);
      return () => {
        this.wildcardListeners.delete(handler);
      };
    }
    let set = this.topicListeners.get(topic);
    if (!set) {
      set = new Set();
      this.topicListeners.set(topic, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) {
        this.topicListeners.delete(topic);
      }
    };
  }

  public onStorageSync(handler: StorageSyncHandler): () => void {
    this.storageListeners.add(handler);
    return () => {
      this.storageListeners.delete(handler);
    };
  }

  private vaultKey(gadgetId: string, key: string): string {
    return `gadgetos:vault:${gadgetId}:${key}`;
  }

  public getGadgetStorage<T = unknown>(gadgetId: string, key: string): T | null {
    const fullKey = this.vaultKey(gadgetId, key);
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(fullKey);
        if (raw !== null) {
          return JSON.parse(raw) as T;
        }
      }
    } catch {
      // Fallback to in-memory vault
    }
    const mem = this.fallbackMemoryVault.get(fullKey);
    return mem !== undefined ? (JSON.parse(mem) as T) : null;
  }

  public setGadgetStorage(gadgetId: string, key: string, value: unknown): void {
    const fullKey = this.vaultKey(gadgetId, key);
    const serialized = JSON.stringify(value);
    this.fallbackMemoryVault.set(fullKey, serialized);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(fullKey, serialized);
      }
    } catch {
      // Ignore storage quota errors in restricted environments
    }

    const envelope: MeshEnvelope = {
      kind: 'storage_sync',
      senderInstanceId: this.instanceId,
      gadgetId,
      storageKey: key,
      storageValue: value,
      timestamp: Date.now(),
    };

    for (const fn of this.storageListeners) {
      fn(gadgetId, key, value);
    }
    this.channel?.postMessage(envelope);
  }

  public close(): void {
    this.channel?.close();
    this.channel = null;
    this.topicListeners.clear();
    this.wildcardListeners.clear();
    this.storageListeners.clear();
  }
}

export const globalMeshBus = new OsMeshBus();

export function parseWindowPopoutRoute(pathname: string): string | null {
  const match = /^\/window\/([a-zA-Z0-9_-]+)\/?$/.exec(pathname.trim());
  return match ? match[1] : null;
}

export function parseSharedGadgetRoute(pathname: string): string | null {
  const match = /^\/g\/([a-zA-Z0-9_-]+)\/?$/.exec(pathname.trim());
  return match ? match[1] : null;
}
