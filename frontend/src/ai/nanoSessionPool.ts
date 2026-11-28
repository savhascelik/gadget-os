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
const UNSUPPORTED_NANO_SCHEMA_KEYS = new Set([
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
  'patternProperties',
  '$ref',
  '$defs',
  'definitions',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
]);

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
 * Normalizes a JSON Schema so Chrome's on-device constrained decoder (`llguidance`)
 * never rejects valid Gadget schemas with `NotSupportedError`. If an object node
 * intentionally leaves `properties` open (e.g. free-form `items: { type: "object" }`),
 * returns `null` so execution stays 100% on Local Nano via prompt-level JSON instructions.
 */
export function sanitizeSchemaForChromeNano(
  node: Record<string, unknown> | undefined
): Record<string, unknown> | null {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return null;

  const cleaned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(node)) {
    if (UNSUPPORTED_NANO_SCHEMA_KEYS.has(key)) continue;
    if (key === 'additionalProperties' && val === true) continue;
    cleaned[key] = val;
  }

  if (cleaned.type === 'object') {
    const rawProps = cleaned.properties;
    if (!rawProps || typeof rawProps !== 'object' || Array.isArray(rawProps)) {
      return null;
    }
    const entries = Object.entries(rawProps as Record<string, unknown>);
    if (entries.length === 0) {
      return null;
    }
    const nextProps: Record<string, unknown> = {};
    for (const [propName, propSchema] of entries) {
      if (propSchema && typeof propSchema === 'object' && !Array.isArray(propSchema)) {
        const sub = sanitizeSchemaForChromeNano(propSchema as Record<string, unknown>);
        if (!sub) return null;
        nextProps[propName] = sub;
      } else {
        nextProps[propName] = propSchema;
      }
    }
    cleaned.properties = nextProps;
    if (cleaned.additionalProperties === undefined) {
      cleaned.additionalProperties = false;
    }
  } else if (cleaned.type === 'array' && cleaned.items && typeof cleaned.items === 'object') {
    const subItems = sanitizeSchemaForChromeNano(cleaned.items as Record<string, unknown>);
    if (!subItems) return null;
    cleaned.items = subItems;
  }

  return cleaned;
}

function appendJsonSchemaInstruction(
  userContent: Array<{ type: string; value: unknown }>,
  schema: Record<string, unknown>
): Array<{ type: string; value: unknown }> {
  const instruction = `\n\nRespond ONLY with valid JSON conforming to this schema:\n${JSON.stringify(schema)}`;
  const clonedContent = userContent.map((part) => ({ ...part }));
  const textIdx = clonedContent.findIndex((p) => p.type === 'text' && typeof p.value === 'string');
  if (textIdx >= 0) {
    clonedContent[textIdx].value = `${String(clonedContent[textIdx].value)}${instruction}`;
  } else {
    clonedContent.unshift({ type: 'text', value: instruction.trim() });
  }
  return clonedContent;
}

async function promptLocalNanoSession(
  session: BrowserLanguageModelSession,
  userContent: Array<{ type: string; value: unknown }>,
  jsonConstraint?: Record<string, unknown>
): Promise<string> {
  if (!jsonConstraint) {
    return session.prompt([{ role: 'user', content: userContent }]);
  }

  const safeConstraint = sanitizeSchemaForChromeNano(jsonConstraint);
  if (safeConstraint) {
    try {
      return await session.prompt([{ role: 'user', content: userContent }], {
        responseConstraint: safeConstraint,
      });
    } catch (err) {
      const name = (err as { name?: string })?.name ?? '';
      if (name !== 'NotSupportedError' && name !== 'SyntaxError' && !(err instanceof TypeError)) {
        throw err;
      }
      // Stay 100% on Local Chrome Gemini Nano by enforcing JSON via prompt instruction
    }
  }

  const fallbackContent = appendJsonSchemaInstruction(userContent, jsonConstraint);
  return session.prompt([{ role: 'user', content: fallbackContent }]);
}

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
  const createOpts = {
    expectedInputs: expectedModalities,
    expectedOutputs: [{ type: 'text' as const }],
    ...(systemPrompt
      ? { initialPrompts: [{ role: 'system' as const, content: systemPrompt }] }
      : {}),
  };

  // Multimodal image sessions are created cleanly per-invocation (Chrome's session.clone() does not reliably clone image sessions)
  if (hasImage) {
    const visionSession = await directLM.create(createOpts);
    try {
      return await promptLocalNanoSession(visionSession, userContent, jsonConstraint);
    } finally {
      visionSession.destroy?.();
    }
  }

  const poolKey = `txt::${systemPrompt}`;
  let cached = warmPool.get(poolKey);
  if (cached && typeof cached.baseSession.clone === 'function') {
    touchEntry(cached, idleTtlMs);
    let cloned: BrowserLanguageModelSession | null = null;
    try {
      cloned = await cached.baseSession.clone();
    } catch {
      destroyEntry(poolKey);
      cached = undefined;
    }
    if (cloned) {
      try {
        return await promptLocalNanoSession(cloned, userContent, jsonConstraint);
      } finally {
        cloned.destroy?.();
      }
    }
  }

  const freshSession = (await directLM.create(createOpts)) as PooledLanguageModelSession;

  if (typeof freshSession.clone === 'function') {
    let cloned: BrowserLanguageModelSession | null = null;
    try {
      cloned = await freshSession.clone();
    } catch {
      cloned = null;
    }

    if (cloned) {
      evictLeastRecentlyUsedIfFull();
      const entry: WarmSessionEntry = {
        key: poolKey,
        baseSession: freshSession,
        lastUsedMs: Date.now(),
        idleTimer: setTimeout(() => destroyEntry(poolKey), idleTtlMs),
      };
      touchEntry(entry, idleTtlMs);
      warmPool.set(poolKey, entry);

      try {
        return await promptLocalNanoSession(cloned, userContent, jsonConstraint);
      } finally {
        cloned.destroy?.();
      }
    }
  }

  try {
    return await promptLocalNanoSession(freshSession, userContent, jsonConstraint);
  } finally {
    freshSession.destroy?.();
  }
}
