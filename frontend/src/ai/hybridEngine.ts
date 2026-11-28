import { InferenceMode } from 'firebase/ai';
import { meterClientUsage } from '../api/creditsAiClient';
import { assertActiveGeminiModel, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import { isCustomModelProviderActive } from './firebaseClient';
import type {
  InferenceExecutionResult,
  MasterTaskInput,
  MasterTaskSpec,
  NanoTaskInput,
  NanoTaskSpec,
} from './gadgetSpec';
import { globalNanoScheduler, type LocalNanoScheduler, type NanoQueuePriority } from './localNanoQueue';
import { normalizeInlineImageData, stripJsonCodeFences } from './localNanoRuntime';
import { executeThreeStageNanoCascade } from './nanoCascadeRunner';
import {
  buildFirebaseResponseSchema,
  buildJsonSchemaConstraint,
  hasUnconstrainedObjectField,
} from './schemaBuilder';

export * from './localNanoQueue';
export * from './localNanoRuntime';
export * from './nanoSessionPool';
export * from './gadgetCompiler';
export * from './codeModeRunner';
export * from './cloudBridge';
export * from './iconGenerator';

export async function runMasterTask<T = Record<string, unknown>>(
  task: MasterTaskSpec | NanoTaskSpec,
  input: MasterTaskInput,
  options: { cfg?: FrontendEnv } = {}
): Promise<InferenceExecutionResult<T>> {
  const cfg = options.cfg ?? getEffectiveEnv();
  assertActiveGeminiModel(cfg.architectModel, 'VITE_ARCHITECT_MODEL');

  const unconstrained = hasUnconstrainedObjectField(task.fields);
  const responseSchema = unconstrained
    ? undefined
    : buildFirebaseResponseSchema(task.fields, { allowDelegation: false });
  const promptText = input.reason ? `Escalation Context: ${input.reason}\n\nInput:\n${input.text}` : input.text;

  const startedAt = performance.now();
  const cloudRes = await executeHybridCloudGeneration({
    taskType: 'master_task',
    prompt: promptText,
    systemInstruction: task.instruction,
    responseJsonSchema: responseSchema
      ? (JSON.parse(JSON.stringify(responseSchema)) as Record<string, unknown>)
      : undefined,
    cfg,
    buildFirebaseParams: (modelId) => ({
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: modelId,
        systemInstruction: task.instruction,
        generationConfig: {
          responseMimeType: 'application/json',
          ...(responseSchema ? { responseSchema } : {}),
        },
      },
    }),
  });

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  return {
    data: JSON.parse(stripJsonCodeFences(cloudRes.text)) as T,
    source: 'cloud_master',
    modelUsed: cloudRes.modelUsed || cfg.architectModel,
    latencyMs,
  };
}

export async function runNanoTask<T = Record<string, unknown>>(
  task: NanoTaskSpec,
  input: NanoTaskInput,
  options: {
    masterEscalationTask?: MasterTaskSpec;
    cfg?: FrontendEnv;
    priority?: NanoQueuePriority;
    scheduler?: LocalNanoScheduler;
    allowRawTextFallback?: boolean;
  } = {}
): Promise<InferenceExecutionResult<T>> {
  const cfg = options.cfg ?? getEffectiveEnv();
  const priority = options.priority ?? 'interactive';
  const scheduler = options.scheduler ?? globalNanoScheduler;
  assertActiveGeminiModel(cfg.fallbackModel, 'VITE_FALLBACK_MODEL');
  assertActiveGeminiModel(cfg.architectModel, 'VITE_ARCHITECT_MODEL');

  const rawText = input.text ?? '';
  if (!rawText && !input.imageBase64) {
    throw new Error('Nano inference requires non-empty text or imageBase64 input.');
  }

  const normalizedImage = input.imageBase64
    ? normalizeInlineImageData(input.imageBase64, input.mimeType)
    : undefined;

  const allowDelegation = Boolean(task.escalationHint || options.masterEscalationTask);
  const customConstraint = input.responseSchema;
  const unconstrainedCloudSchema = Boolean(customConstraint) || hasUnconstrainedObjectField(task.fields);
  const firebaseSchema = unconstrainedCloudSchema
    ? undefined
    : buildFirebaseResponseSchema(task.fields, { allowDelegation });
  const jsonConstraint =
    customConstraint ??
    (task.fields.length > 0 || allowDelegation
      ? buildJsonSchemaConstraint(task.fields, { allowDelegation })
      : undefined);

  const baseInstruction = input.systemPrompt?.trim() || task.instruction;
  const systemPrompt = task.escalationHint
    ? `${baseInstruction}\nEscalation rule: ${task.escalationHint} Set "_delegateToMaster": true and "_delegationReason" ONLY when escalation is strictly required.`
    : baseInstruction;

  const startedAt = performance.now();
  const { rawJsonText, resolvedSource, modelUsed } = await scheduler.schedule(priority, () =>
    executeThreeStageNanoCascade({
      cfg,
      rawText,
      systemPrompt,
      normalizedImage,
      jsonConstraint,
      firebaseSchema,
      expectJsonMime: Boolean(jsonConstraint || task.fields.length > 0),
    })
  );

  const stripped = stripJsonCodeFences(rawJsonText);
  let parsed: Record<string, unknown>;
  try {
    const candidate = JSON.parse(stripped) as unknown;
    parsed =
      candidate && typeof candidate === 'object' && !Array.isArray(candidate)
        ? (candidate as Record<string, unknown>)
        : { result: candidate, text: stripped };
  } catch (parseErr) {
    if (!options.allowRawTextFallback) throw parseErr;
    parsed = { text: rawJsonText };
  }

  if (parsed._delegateToMaster === true) {
    const delegationReason =
      typeof parsed._delegationReason === 'string' && parsed._delegationReason.trim()
        ? parsed._delegationReason.trim()
        : 'Escalated by Local Nano due to task complexity.';

    const masterResult = await runMasterTask<T>(
      options.masterEscalationTask ?? task,
      { text: rawText || 'Analyze escalated multimodal task.', reason: delegationReason },
      { cfg }
    );
    return {
      data: masterResult.data,
      source: 'cloud_master_delegated',
      modelUsed: masterResult.modelUsed,
      delegatedReason: delegationReason,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  }

  delete parsed._delegateToMaster;
  delete parsed._delegationReason;

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  if (!isCustomModelProviderActive() && resolvedSource === 'on_device') {
    void meterClientUsage({
      source: 'on_device',
      modelId: 'gemini-nano-local',
      taskType: task.id,
      promptTokens: Math.max(20, Math.ceil(rawText.length / 4)),
      completionTokens: Math.max(16, Math.ceil(rawJsonText.length / 4)),
      latencyMs,
    }).catch(() => undefined);
  }

  return { data: parsed as T, source: resolvedSource, modelUsed, latencyMs };
}

export async function runAdHocNanoPrompt<T = Record<string, unknown>>(
  input: NanoTaskInput,
  options: { cfg?: FrontendEnv; priority?: NanoQueuePriority; scheduler?: LocalNanoScheduler } = {}
): Promise<InferenceExecutionResult<T>> {
  const adHocTask: NanoTaskSpec = {
    id: 'ad_hoc_prompt',
    label: 'Direct Gadget Prompt',
    modality: input.imageBase64 ? 'image_and_text' : 'text',
    instruction: input.systemPrompt?.trim() ?? '',
    fields: [],
  };
  return runNanoTask<T>(adHocTask, input, {
    ...options,
    allowRawTextFallback: !input.responseSchema,
  });
}
