import type { HybridParams, ModelParams } from 'firebase/ai';
import { callServerCloudAi, meterClientUsage } from '../api/creditsAiClient';
import type { CreditWallet } from '../api/types';
import { isFirebaseConfigured, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import {
  CloudCredentialsRequiredError,
  generateCloudContentWithFailover,
  isCustomModelProviderActive,
} from './firebaseClient';

export type CloudBridgeTaskType =
  | 'compile_gadget'
  | 'master_task'
  | 'code_mode'
  | 'generate_svg_icon';

export interface HybridCloudGenerationRequest {
  taskType: CloudBridgeTaskType;
  prompt: string;
  systemInstruction?: string;
  responseJsonSchema?: Record<string, unknown>;
  gadgetId?: string;
  cfg?: FrontendEnv;
  buildFirebaseParams: (modelId: string) => ModelParams | HybridParams;
}

export interface HybridCloudGenerationResult {
  text: string;
  modelUsed: string;
  walletAfter?: CreditWallet;
}

export async function executeHybridCloudGeneration(
  req: HybridCloudGenerationRequest
): Promise<HybridCloudGenerationResult> {
  const cfg = req.cfg ?? getEffectiveEnv();

  // Hermetic unit test path when setModelProviderForTesting is active
  if (isCustomModelProviderActive()) {
    const { result, usedModel } = await generateCloudContentWithFailover(
      req.buildFirebaseParams,
      req.prompt,
      cfg
    );
    return { text: result.response.text(), modelUsed: usedModel };
  }

  const wantsCarbon = cfg.architectModel === 'carbon-architect';
  const firebaseReady = isFirebaseConfigured(cfg);

  if (wantsCarbon || !firebaseReady) {
    try {
      const serverRes = await callServerCloudAi({
        taskType: req.taskType,
        modelId: cfg.architectModel,
        systemInstruction: req.systemInstruction,
        prompt: req.prompt,
        responseJsonSchema: req.responseJsonSchema,
        gadgetId: req.gadgetId,
      });
      return {
        text: serverRes.text,
        modelUsed: serverRes.modelUsed,
        walletAfter: serverRes.usage?.walletAfter,
      };
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const code = (err as { code?: string })?.code;
      if (
        status === 402 ||
        status === 403 ||
        code === 'INSUFFICIENT_CREDITS' ||
        code === 'CARBON_PERMISSION_REQUIRED'
      ) {
        throw err;
      }
      if (wantsCarbon) {
        throw err instanceof Error
          ? err
          : new Error('Carbon Ultra Architect server endpoint is currently unavailable.');
      }
      if (!firebaseReady) {
        throw new CloudCredentialsRequiredError();
      }
      // Otherwise (503 SERVER_KEY_UNCONFIGURED or network offline while client Firebase is configured),
      // fall through seamlessly to client-side firebase/ai failover below!
    }
  }

  const { result, usedModel } = await generateCloudContentWithFailover(
    req.buildFirebaseParams,
    req.prompt,
    cfg
  );
  const text = result.response.text();

  const promptTokens = Math.max(
    32,
    Math.ceil(((req.systemInstruction?.length ?? 0) + req.prompt.length) / 4)
  );
  const completionTokens = Math.max(24, Math.ceil(text.length / 4));

  void meterClientUsage({
    source: req.taskType === 'compile_gadget' ? 'cloud_master' : 'in_cloud',
    modelId: usedModel,
    taskType: req.taskType,
    promptTokens,
    completionTokens,
    gadgetId: req.gadgetId,
  }).catch(() => undefined);

  return {
    text,
    modelUsed: usedModel,
  };
}
