import type {
  BrowserLanguageModelSession,
  BrowserLanguageModelStatic,
} from './localNanoRuntime';

export interface PooledLanguageModelSession extends BrowserLanguageModelSession {
  clone?: () => Promise<BrowserLanguageModelSession>;
}

interface WarmSessionEntry {
  key: string;
  baseSession: PooledLanguageModelSession;
  lastUsedMs: number;
  idleTimer: ReturnType<typeof setTimeout>;
}

const MAX_WARM_SESSIONS = 4;
const DEFAULT_IDLE_TTL_MS = 90_000;

const warmPool = new Map<string, WarmSessionEntry>();

function destroyEntry(key: string): void {
  const existing = warmPool.get(key);
  if (!existing) return;
  warmPool.delete(key);
  clearTimeout(existing.idleTimer);
  try {
    existing.baseSession.destroy?.();
  } catch {
    // Ignore cleanup errors on already-closed browser sessions
  }
}

function touchEntry(entry: WarmSessionEntry, idleTtlMs: number): void {
  entry.lastUsedMs = Date.now();
  clearTimeout(entry.idleTimer);
  entry.idleTimer = setTimeout(() => {
    destroyEntry(entry.key);
  }, idleTtlMs);
  if (typeof (entry.idleTimer as unknown as { unref?: () => void }).unref === 'function') {
    (entry.idleTimer as unknown as { unref: () => void }).unref();
  }
}

function evictLeastRecentlyUsedIfFull(): void {
  if (warmPool.size < MAX_WARM_SESSIONS) return;
  let oldestKey: string | null = null;
  let oldestTs = Infinity;
  for (const [key, entry] of warmPool.entries()) {
    if (entry.lastUsedMs < oldestTs) {
      oldestTs = entry.lastUsedMs;
      oldestKey = key;
    }
  }
  if (oldestKey !== null) {
    destroyEntry(oldestKey);
  }
}

export function clearNanoSessionPool(): void {
  for (const key of Array.from(warmPool.keys())) {
    destroyEntry(key);
  }
}

export function getNanoSessionPoolStats(): { size: number; keys: string[] } {
  return {
    size: warmPool.size,
    keys: Array.from(warmPool.keys()),
  };
}

/**
 * App-agnostic LRU + Idle-TTL specialist session pool for Chrome's built-in
 * `window.LanguageModel`. Keeps up to 4 distinct `(modality + systemPrompt)`
 * KV-cache templates warm and executes each prompt on an isolated `clone()`
 * (destroying the clone immediately after completion so conversation context
 * never leaks across frames/items, and destroying templates automatically when
 * evicted or idle). Falls back cleanly to single-use `create()` when `.clone()`
 * is unavailable.
 */
export async function executeWithPooledNanoSession(params: {
  directLM: BrowserLanguageModelStatic;
  expectedModalities: Array<{ type: 'text' | 'image' }>;
  systemPrompt: string;
  userContent: Array<{ type: string; value: unknown }>;
  jsonConstraint?: Record<string, unknown>;
  idleTtlMs?: number;
}): Promise<string> {
  const {
    directLM,
    expectedModalities,
    systemPrompt,
    userContent,
    jsonConstraint,
    idleTtlMs = DEFAULT_IDLE_TTL_MS,
  } = params;

  const hasImage = expectedModalities.some((m) => m.type === 'image');
  const poolKey = `${hasImage ? 'img+txt' : 'txt'}::${systemPrompt}`;
  const createOpts = {
    expectedInputs: expectedModalities,
    expectedOutputs: [{ type: 'text' as const }],
    ...(systemPrompt
      ? { initialPrompts: [{ role: 'system' as const, content: [{ type: 'text' as const, value: systemPrompt }] }] }
      : {}),
  };
  const promptOpts = jsonConstraint ? { responseConstraint: jsonConstraint } : undefined;

  let cached = warmPool.get(poolKey);
  if (cached && typeof cached.baseSession.clone === 'function') {
    touchEntry(cached, idleTtlMs);
    try {
      const cloned = await cached.baseSession.clone();
      try {
        return await cloned.prompt([{ role: 'user', content: userContent }], promptOpts);
      } finally {
        cloned.destroy?.();
      }
    } catch {
      // Base session became stale or disconnected; evict and recreate cleanly
      destroyEntry(poolKey);
      cached = undefined;
    }
  }

  const freshSession = (await directLM.create(createOpts)) as PooledLanguageModelSession;

  if (typeof freshSession.clone === 'function') {
    evictLeastRecentlyUsedIfFull();
    const entry: WarmSessionEntry = {
      key: poolKey,
      baseSession: freshSession,
      lastUsedMs: Date.now(),
      idleTimer: setTimeout(() => destroyEntry(poolKey), idleTtlMs),
    };
    touchEntry(entry, idleTtlMs);
    warmPool.set(poolKey, entry);

    const cloned = await freshSession.clone();
    try {
      return await cloned.prompt([{ role: 'user', content: userContent }], promptOpts);
    } finally {
      cloned.destroy?.();
    }
  }

  // Fallback for environments where session.clone() is not implemented
  try {
    return await freshSession.prompt([{ role: 'user', content: userContent }], promptOpts);
  } finally {
    freshSession.destroy?.();
  }
}
