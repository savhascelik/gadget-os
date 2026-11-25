import { InferenceMode, ThinkingLevel } from 'firebase/ai';
import { assertActiveGeminiModel, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import { stripJsonCodeFences } from './localNanoRuntime';
import { buildCodeModeSystemPrompt } from './prompts';
import { buildCodeModeResponseSchema } from './schemaBuilder';

export interface CodeModeToolAdapter {
  searchTools(
    query: string,
    limit?: number
  ): Array<{
    name: string;
    description: string;
    inputSchema: Record<string, { type: string; description: string; required?: boolean }>;
  }>;
  listTools?(): Array<{
    name: string;
    description: string;
    inputSchema: Record<string, { type: string; description: string; required?: boolean }>;
  }>;
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
  emitBusEvent?(topic: string, payload: unknown): void;
}

export interface GlobalCodeModeResult {
  planSummary: string;
  matchedTools: string[];
  executedCode: string;
  output: unknown;
  latencyMs: number;
}

export async function runGlobalCodeMode(
  command: string,
  registry: CodeModeToolAdapter,
  options: { cfg?: FrontendEnv } = {}
): Promise<GlobalCodeModeResult> {
  const cfg = options.cfg ?? getEffectiveEnv();
  assertActiveGeminiModel(cfg.architectModel, 'VITE_ARCHITECT_MODEL');

  const trimmed = command.trim();
  if (!trimmed) {
    throw new Error('Global Code Mode command must not be empty.');
  }

  const matched = registry.searchTools(trimmed, 6);
  const topTools = [...matched];
  if (topTools.length < 6 && typeof registry.listTools === 'function') {
    const seen = new Set(topTools.map((t) => t.name));
    for (const candidate of registry.listTools()) {
      if (topTools.length >= 8) break;
      if (!seen.has(candidate.name)) {
        seen.add(candidate.name);
        topTools.push(candidate);
      }
    }
  }
  const toolsPromptBlock = topTools
    .map((t) => `- ${t.name}: ${t.description} | args=${JSON.stringify(t.inputSchema)}`)
    .join('\n');

  const systemInstruction = buildCodeModeSystemPrompt(toolsPromptBlock);
  const responseSchema = buildCodeModeResponseSchema();

  const startedAt = performance.now();
  const cloudRes = await executeHybridCloudGeneration({
    taskType: 'code_mode',
    prompt: trimmed,
    systemInstruction,
    responseJsonSchema: JSON.parse(JSON.stringify(responseSchema)) as Record<string, unknown>,
    cfg,
    buildFirebaseParams: (modelId) => ({
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: modelId,
        systemInstruction,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
        },
      },
    }),
  });

  const plan = JSON.parse(stripJsonCodeFences(cloudRes.text)) as {
    planSummary: string;
    matchedToolNames: string[];
    asyncJsBody: string;
  };

  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
    ...args: string[]
  ) => (...callArgs: unknown[]) => Promise<unknown>;

  const sandboxedRunner = new AsyncFunction(
    'tools',
    'bus',
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'window',
    'document',
    'globalThis',
    `"use strict";\n${plan.asyncJsBody}`
  );

  const safeTools = Object.freeze({
    call: (name: string, args: Record<string, unknown> = {}) => registry.callTool(name, args),
  });
  const safeBus = Object.freeze({
    emit: (topic: string, payload: unknown) => registry.emitBusEvent?.(topic, payload),
  });

  const output = await sandboxedRunner(
    safeTools,
    safeBus,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined
  );

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  return {
    planSummary: plan.planSummary,
    matchedTools: plan.matchedToolNames ?? topTools.map((t) => t.name),
    executedCode: plan.asyncJsBody,
    output,
    latencyMs,
  };
}
