import type { HybridParams, ModelParams } from 'firebase/ai';
import { callServerCloudAi } from '../api/creditsAiClient';
import type { ApiError } from '../api/httpClient';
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
  | 'generate_svg_icon'
  | 'nano_fallback';

export interface HybridCloudGenerationRequest {
  taskType: CloudBridgeTaskType;
  prompt: string;
  modelIdOverride?: string;
  systemInstruction?: string;
  responseJsonSchema?: Record<string, unknown>;
  inlineImage?: { mimeType: string; data: string };
  gadgetId?: string;
  cfg?: FrontendEnv;
  buildFirebaseParams: (modelId: string) => ModelParams | HybridParams;
}

export interface HybridCloudGenerationResult {
  text: string;
  modelUsed: string;
  walletAfter?: CreditWallet;
}

function buildCloudGateError(status: number, code: string | undefined, message: string): ApiError {
  const err = new Error(message) as ApiError;
  err.status = status;
  if (code) err.code = code;
  return err;
}

function normalizeBackendCloudError(err: unknown, cfg: FrontendEnv): Error {
  const status = (err as ApiError)?.status;
  const code = (err as ApiError)?.code;
  const rawMessage = err instanceof Error ? err.message : String(err);
  const hasServerDetail = Boolean(rawMessage && !/^API request failed \(\d+\)$/.test(rawMessage));

  if (status === 401 || code === 'GUEST_AUTH_REQUIRED') {
    return buildCloudGateError(
      status ?? 401,
      code ?? 'GUEST_AUTH_REQUIRED',
      hasServerDetail
        ? rawMessage
        : 'Sign in or create a free account (+50 Starter Bonus Credits) to compile and run Cloud Architect tasks.'
    );
  }

  if (status === 402 || code === 'INSUFFICIENT_CREDITS') {
    return buildCloudGateError(
      status ?? 402,
      code ?? 'INSUFFICIENT_CREDITS',
      hasServerDetail
        ? rawMessage
        : 'Insufficient Cloud credits for this operation. Installed Local Gemini Nano apps continue running for 0.00 cr.'
    );
  }

  if (status === 403) {
    const fallback403 =
      code === 'CARBON_PERMISSION_REQUIRED'
        ? 'Carbon Ultra Architect requires a Pro or Judge VIP workspace.'
        : code === 'ACCOUNT_SUSPENDED'
          ? 'This workspace account has been suspended.'
          : 'Your current account role is not authorized for this Cloud AI action.';
    return buildCloudGateError(403, code ?? 'ROLE_FORBIDDEN', hasServerDetail ? rawMessage : fallback403);
  }

  if (status === 429 || code === 'RATE_LIMITED' || code === 'CREDIT_LIMIT_EXCEEDED') {
    return buildCloudGateError(
      status ?? 429,
      code ?? 'RATE_LIMITED',
      hasServerDetail
        ? rawMessage
        : 'Cloud AI rate or credit spend limit reached. Please wait briefly before retrying.'
    );
  }

  if (!status && !isFirebaseConfigured(cfg)) {
    return new CloudCredentialsRequiredError(
      'Backend Cloud AI gateway (/api/v1/ai/cloud) is unreachable in offline mode.'
    );
  }

  if (status) {
    return buildCloudGateError(status, code, rawMessage || 'Backend Cloud AI request failed.');
  }

  return err instanceof Error
    ? err
    : new Error('Backend Cloud AI gateway (/api/v1/ai/cloud) is currently unreachable.');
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

  // Mandatory Backend Cloud Gate: ZERO client-side Firebase AI bypass
  try {
    const serverRes = await callServerCloudAi({
      taskType: req.taskType,
      modelId: req.modelIdOverride ?? cfg.architectModel,
      systemInstruction: req.systemInstruction,
      prompt: req.prompt,
      responseJsonSchema: req.responseJsonSchema,
      inlineImage: req.inlineImage,
      gadgetId: req.gadgetId,
    });
    return {
      text: serverRes.text,
      modelUsed: serverRes.modelUsed,
      walletAfter: serverRes.usage?.walletAfter,
    };
  } catch (err) {
    throw normalizeBackendCloudError(err, cfg);
  }
}
