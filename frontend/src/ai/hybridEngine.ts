import { InferenceMode, InferenceSource, ThinkingLevel, type Part } from 'firebase/ai';
import { meterClientUsage } from '../api/creditsAiClient';
import { assertActiveGeminiModel, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import {
  CloudCredentialsRequiredError,
  isCustomModelProviderActive,
  resolveGenerativeModel,
} from './firebaseClient';
import type {
  InferenceExecutionResult,
  MasterTaskInput,
  MasterTaskSpec,
  NanoTaskInput,
  NanoTaskSpec,
} from './gadgetSpec';
import {
  globalNanoScheduler,
  type LocalNanoScheduler,
  type NanoQueuePriority,
} from './localNanoQueue';
import {
  getBrowserLanguageModel,
  normalizeInlineImageData,
  stripJsonCodeFences,
} from './localNanoRuntime';
import { buildFirebaseResponseSchema, buildJsonSchemaConstraint } from './schemaBuilder';

export * from './localNanoQueue';
export * from './localNanoRuntime';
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

  const responseSchema = buildFirebaseResponseSchema(task.fields, {
    allowDelegation: false,
    maxFields: Math.max(cfg.maxNanoSchemaFields, task.fields.length, 12),
  });

  const promptText = input.reason
    ? `Escalation Context: ${input.reason}\n\nInput:\n${input.text}`
    : input.text;

  const startedAt = performance.now();
  const cloudRes = await executeHybridCloudGeneration({
    taskType: 'master_task',
    prompt: promptText,
    systemInstruction: task.instruction,
    responseJsonSchema: JSON.parse(JSON.stringify(responseSchema)) as Record<string, unknown>,
    cfg,
    buildFirebaseParams: (modelId) => ({
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: modelId,
        systemInstruction: task.instruction,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: {
            thinkingLevel: modelId.includes('lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
        },
      },
    }),
  });

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const parsed = JSON.parse(stripJsonCodeFences(cloudRes.text)) as T;

  return { data: parsed, source: 'cloud_master', latencyMs };
}

export async function runNanoTask<T = Record<string, unknown>>(
  task: NanoTaskSpec,
  input: NanoTaskInput,
  options: {
    masterEscalationTask?: MasterTaskSpec;
    cfg?: FrontendEnv;
    priority?: NanoQueuePriority;
    scheduler?: LocalNanoScheduler;
  } = {}
): Promise<InferenceExecutionResult<T>> {
  const cfg = options.cfg ?? getEffectiveEnv();
  const priority = options.priority ?? 'interactive';
  const scheduler = options.scheduler ?? globalNanoScheduler;
  assertActiveGeminiModel(cfg.fallbackModel, 'VITE_FALLBACK_MODEL');
  assertActiveGeminiModel(cfg.architectModel, 'VITE_ARCHITECT_MODEL');

  const boundedText = (input.text ?? '').slice(0, cfg.maxNanoInputChars);
  if (!boundedText && !input.imageBase64) {
    throw new Error('runNanoTask requires non-empty text or imageBase64 input.');
  }

  const allowDelegation = Boolean(task.escalationHint || options.masterEscalationTask);
  const firebaseSchema = buildFirebaseResponseSchema(task.fields, {
    allowDelegation,
    maxFields: cfg.maxNanoSchemaFields,
  });
  const jsonConstraint = buildJsonSchemaConstraint(task.fields, {
    allowDelegation,
    maxFields: cfg.maxNanoSchemaFields,
  });

  const systemPrompt = task.escalationHint
    ? `${task.instruction}\nEscalation rule: ${task.escalationHint} Set "_delegateToMaster": true and "_delegationReason" ONLY when escalation is strictly required.`
    : task.instruction;

  const parts: Part[] = [];
  if (boundedText) parts.push({ type: 'text', text: boundedText });
  if (input.imageBase64) {
    parts.push({ type: 'inlineData', inlineData: normalizeInlineImageData(input.imageBase64, input.mimeType) });
  }

  const startedAt = performance.now();
  const { rawJsonText, resolvedSource } = await scheduler.schedule(priority, async () => {
    let textOut = '';
    let sourceOut: 'on_device' | 'in_cloud_fallback' = 'on_device';

    if (input.imageBase64) {
      const directLM = getBrowserLanguageModel();
      if (directLM && typeof directLM.availability === 'function') {
        try {
          const visionAvail = await directLM.availability({
            expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
            expectedOutputs: [{ type: 'text', languages: ['en'] }],
          });
          if (visionAvail === 'downloadable' || visionAvail === 'after-download') {
            const warm = await directLM.create({
              expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
              expectedOutputs: [{ type: 'text', languages: ['en'] }],
            });
            warm.destroy?.();
          }
        } catch {
          // Proceed to Firebase PREFER_ON_DEVICE safety net
        }
      }
    }

    let usedFirebase = false;
    try {
      const model = resolveGenerativeModel(
        {
          mode: InferenceMode.PREFER_ON_DEVICE,
          onDeviceParams: {
            createOptions: {
              expectedInputs: input.imageBase64
                ? [{ type: 'text', languages: ['en'] }, { type: 'image' }]
                : [{ type: 'text', languages: ['en'] }],
              expectedOutputs: [{ type: 'text', languages: ['en'] }],
              initialPrompts: [{ role: 'system', content: [{ type: 'text', value: systemPrompt }] }],
            },
            promptOptions: { responseConstraint: jsonConstraint },
          },
          inCloudParams: {
            model: cfg.fallbackModel,
            systemInstruction: systemPrompt,
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: firebaseSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          },
        },
        cfg
      );

      const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
      textOut = result.response.text();
      sourceOut =
        result.response.inferenceSource === InferenceSource.IN_CLOUD
          ? 'in_cloud_fallback'
          : 'on_device';
      usedFirebase = true;
    } catch (err) {
      if (!(err instanceof CloudCredentialsRequiredError)) throw err;
    }

    if (!usedFirebase) {
      const directLM = getBrowserLanguageModel();
      if (!directLM) throw new CloudCredentialsRequiredError();
      const session = await directLM.create({
        initialPrompts: [{ role: 'system', content: [{ type: 'text', value: systemPrompt }] }],
      });
      try {
        const userContent: Array<{ type: string; value: unknown }> = [];
        if (boundedText) userContent.push({ type: 'text', value: boundedText });
        if (input.imageBase64) {
          const inlineData = normalizeInlineImageData(input.imageBase64, input.mimeType);
          const blobRes = await fetch(`data:${inlineData.mimeType};base64,${inlineData.data}`);
          const blob = await blobRes.blob();
          const bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : blob;
          userContent.push({ type: 'image', value: bitmap });
        }
        textOut = await session.prompt([{ role: 'user', content: userContent }], {
          responseConstraint: jsonConstraint,
        });
        sourceOut = 'on_device';
      } finally {
        session.destroy?.();
      }
    }

    return { rawJsonText: textOut, resolvedSource: sourceOut };
  });

  const parsed = JSON.parse(stripJsonCodeFences(rawJsonText)) as Record<string, unknown>;

  if (parsed._delegateToMaster === true) {
    const delegationReason =
      typeof parsed._delegationReason === 'string' && parsed._delegationReason.trim()
        ? parsed._delegationReason.trim()
        : 'Escalated by Local Nano due to task complexity.';

    const masterResult = await runMasterTask<T>(
      options.masterEscalationTask ?? task,
      { text: boundedText || 'Analyze escalated multimodal task.', reason: delegationReason },
      { cfg }
    );
    return {
      data: masterResult.data,
      source: 'cloud_master_delegated',
      delegatedReason: delegationReason,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  }

  delete parsed._delegateToMaster;
  delete parsed._delegationReason;

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  if (!isCustomModelProviderActive()) {
    void meterClientUsage({
      source: resolvedSource === 'on_device' ? 'on_device' : 'in_cloud',
      modelId: resolvedSource === 'on_device' ? 'gemini-nano-local' : cfg.fallbackModel,
      taskType: task.id,
      promptTokens: Math.max(20, Math.ceil(boundedText.length / 4)),
      completionTokens: Math.max(16, Math.ceil(rawJsonText.length / 4)),
      latencyMs,
    }).catch(() => undefined);
  }

  return { data: parsed as T, source: resolvedSource, latencyMs };
}
