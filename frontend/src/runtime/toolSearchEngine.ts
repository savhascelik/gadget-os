import type { DeclaredToolSpec } from '../ai/gadgetSpec';

export interface RegisteredToolEntry {
  name: string;
  description: string;
  actionName: string;
  inputSchema: DeclaredToolSpec['inputSchema'];
  source: 'gadget' | 'global';
  ownerGadgetId?: string;
  invoke: (args: Record<string, unknown>) => Promise<unknown>;
}

export interface ToolSearchMatch {
  name: string;
  description: string;
  actionName: string;
  inputSchema: DeclaredToolSpec['inputSchema'];
  source: 'gadget' | 'global';
  ownerGadgetId?: string;
  score: number;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'that',
  'this',
  'please',
  'run',
  'use',
  'all',
  'my',
  'to',
  'in',
  'on',
  'of',
  'a',
  'an',
]);

export function tokenizeToolText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function compileGlobalUtilityHandler(
  jsBody: string,
  runtimeHelpers?: {
    bus?: { emit: (topic: string, payload: unknown) => void };
    storage?: {
      get: (key: string) => unknown;
      set: (key: string, value: unknown) => void;
    };
  }
): (args: Record<string, unknown>) => Promise<unknown> {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
    ...params: string[]
  ) => (...callArgs: unknown[]) => Promise<unknown>;

  const fn = new AsyncFunction(
    'args',
    'bus',
    'storage',
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'window',
    'document',
    `"use strict";\n${jsBody}`
  );

  const safeBus = Object.freeze({
    emit: (topic: string, payload: unknown) => runtimeHelpers?.bus?.emit(topic, payload),
  });
  const safeStorage = Object.freeze({
    get: (key: string) => runtimeHelpers?.storage?.get(key) ?? null,
    set: (key: string, value: unknown) => runtimeHelpers?.storage?.set(key, value),
  });

  return async (args: Record<string, unknown>) =>
    fn(args ?? {}, safeBus, safeStorage, undefined, undefined, undefined, undefined, undefined);
}

export function rankToolsByBm25(
  docs: RegisteredToolEntry[],
  query: string,
  limit = 5
): ToolSearchMatch[] {
  if (docs.length === 0) return [];

  const queryTokens = tokenizeToolText(query);
  if (queryTokens.length === 0) {
    return docs.slice(0, limit).map((d) => ({
      name: d.name,
      description: d.description,
      actionName: d.actionName,
      inputSchema: d.inputSchema,
      source: d.source,
      ownerGadgetId: d.ownerGadgetId,
      score: 1,
    }));
  }

  const docTokenSets = docs.map((d) => {
    const nameTokens = tokenizeToolText(d.name);
    const actionTokens = tokenizeToolText(d.actionName);
    const descTokens = tokenizeToolText(d.description);
    const schemaTokens = Object.entries(d.inputSchema).flatMap(([k, v]) => [
      ...tokenizeToolText(k),
      ...tokenizeToolText(v.description ?? ''),
    ]);

    const weightedCounts = new Map<string, number>();
    const addWeighted = (tokens: string[], weight: number) => {
      for (const tok of tokens) {
        weightedCounts.set(tok, (weightedCounts.get(tok) ?? 0) + weight);
      }
    };

    addWeighted(nameTokens, 3.0);
    addWeighted(actionTokens, 2.0);
    addWeighted(descTokens, 1.5);
    addWeighted(schemaTokens, 1.0);

    const length =
      nameTokens.length * 3 +
      actionTokens.length * 2 +
      descTokens.length * 1.5 +
      schemaTokens.length || 1;

    return { entry: d, weightedCounts, length };
  });

  const avgDocLen =
    docTokenSets.reduce((acc, item) => acc + item.length, 0) / docTokenSets.length;
  const k1 = 1.4;
  const b = 0.75;

  const df = new Map<string, number>();
  for (const qTok of queryTokens) {
    let count = 0;
    for (const doc of docTokenSets) {
      for (const docTok of doc.weightedCounts.keys()) {
        if (docTok === qTok || docTok.startsWith(qTok) || qTok.startsWith(docTok)) {
          count += 1;
          break;
        }
      }
    }
    df.set(qTok, count);
  }

  const N = docs.length;
  const scored: ToolSearchMatch[] = [];

  for (const doc of docTokenSets) {
    let score = 0;
    for (const qTok of queryTokens) {
      let tf = doc.weightedCounts.get(qTok) ?? 0;
      if (tf === 0) {
        for (const [docTok, weight] of doc.weightedCounts.entries()) {
          if (docTok.startsWith(qTok) || qTok.startsWith(docTok)) {
            tf += weight * 0.65;
          }
        }
      }
      if (tf <= 0) continue;

      const docFreq = df.get(qTok) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const normTf =
        (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.length / Math.max(1, avgDocLen))));
      score += idf * normTf;
    }

    if (score > 0) {
      scored.push({
        name: doc.entry.name,
        description: doc.entry.description,
        actionName: doc.entry.actionName,
        inputSchema: doc.entry.inputSchema,
        source: doc.entry.source,
        ownerGadgetId: doc.entry.ownerGadgetId,
        score: Math.round(score * 1000) / 1000,
      });
    }
  }

  scored.sort((a, bItem) => bItem.score - a.score);
  return scored.slice(0, limit);
}
