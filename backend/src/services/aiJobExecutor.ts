import crypto from 'node:crypto';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { PreparedCloudExecution } from './aiJobService.js';
import {
  callCarbonOpenAiCompatible,
  callFirebaseAiLogicGenerateContent,
  callServerGeminiGenerateContent,
  type UpstreamAiFailure,
  type UpstreamAiResult,
} from './aiUpstreamClients.js';
import {
  calculateTokenCreditCost,
  ensureWallet,
  InsufficientCreditsError,
  spendCredits,
} from './creditService.js';

export interface CloudExecutionSuccessPayload {
  text: string;
  modelUsed: string;
  assignedModelId: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    creditsCharged: number;
    walletAfter: ReturnType<typeof ensureWallet>;
  };
}

export async function executePreparedCloudAi(
  db: AppDatabase,
  cfg: BackendEnv,
  fetchImpl: typeof fetch,
  prep: PreparedCloudExecution,
  onStage?: (stageMessage: string) => void
): Promise<
  | { ok: true; data: CloudExecutionSuccessPayload }
  | { ok: false; status: 402 | 502; code: string; error: string }
> {
  const hasFirebaseServer = Boolean(cfg.firebaseApiKey && cfg.firebaseProjectId);
  const isCompactTask =
    prep.taskType === 'nano_fallback' || prep.taskType === 'generate_svg_icon';
  const targetMaxOutputTokens = isCompactTask ? 8192 : 65536;

  let upstream: { ok: true; data: UpstreamAiResult } | UpstreamAiFailure = {
    ok: false,
    status: 503,
  };

  if (prep.isCarbon && cfg.carbonApiKey) {
    onStage?.(`Running on ${prep.modelRow.id}`);
    upstream = await callCarbonOpenAiCompatible(
      fetchImpl,
      cfg,
      prep.systemInstruction,
      prep.prompt,
      prep.responseJsonSchema,
      prep.inlineImage,
      targetMaxOutputTokens
    );
  } else if (cfg.serverGeminiApiKey || hasFirebaseServer) {
    const primaryTarget = prep.isCarbon ? cfg.carbonModelId : prep.modelRow.id;
    const candidates = Array.from(
      new Set([primaryTarget, 'gemini-3.5-flash', cfg.fallbackModel].filter(Boolean))
    );

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const candidateModel = candidates[idx];
      onStage?.(
        idx === 0
          ? `Running on ${candidateModel}`
          : `Primary busy — retrying on ${candidateModel}`
      );
      upstream = cfg.serverGeminiApiKey
        ? await callServerGeminiGenerateContent(
            fetchImpl,
            cfg.serverGeminiApiKey,
            candidateModel,
            prep.systemInstruction,
            prep.prompt,
            prep.responseJsonSchema,
            prep.inlineImage,
            targetMaxOutputTokens
          )
        : await callFirebaseAiLogicGenerateContent(
            fetchImpl,
            cfg,
            candidateModel,
            prep.systemInstruction,
            prep.prompt,
            prep.responseJsonSchema,
            prep.inlineImage,
            isCompactTask,
            targetMaxOutputTokens
          );

      if (upstream.ok) break;
      if (
        upstream.status !== 429 &&
        upstream.status !== 500 &&
        upstream.status !== 503 &&
        upstream.reason !== 'MAX_TOKENS' &&
        upstream.reason !== 'EMPTY_OUTPUT'
      ) {
        break;
      }
    }
  }

  if (!upstream.ok) {
    if (upstream.reason === 'MAX_TOKENS') {
      return {
        ok: false,
        status: 502,
        code: 'UPSTREAM_MAX_TOKENS',
        error: 'Cloud AI response hit output token limit and was rejected to prevent truncated code.',
      };
    }
    if (upstream.reason === 'EMPTY_OUTPUT') {
      return {
        ok: false,
        status: 502,
        code: 'UPSTREAM_EMPTY_OUTPUT',
        error: 'Cloud AI provider returned an empty response.',
      };
    }
    return {
      ok: false,
      status: 502,
      code: 'UPSTREAM_AI_ERROR',
      error: `Upstream cloud AI provider returned HTTP ${upstream.status}.`,
    };
  }

  const wallet = ensureWallet(db.sqlite, prep.user.id, prep.permissions.initial_bonus_credits);
  const rawCost = calculateTokenCreditCost(
    prep.modelRow,
    upstream.data.promptTokens,
    upstream.data.completionTokens
  );
  const creditsCharged = Math.min(wallet.totalBalance, rawCost);

  try {
    const walletAfter = spendCredits(db.sqlite, {
      userId: prep.user.id,
      cost: creditsCharged,
      description: `Server ${prep.modelRow.id} (${prep.taskType})`,
      modelId: prep.modelRow.id,
    });

    const now = new Date().toISOString();
    db.sqlite
      .prepare(
        `INSERT INTO ai_usage_logs (
          id, user_id, model_id, task_type, source, prompt_tokens, completion_tokens,
          credits_charged, credits_saved, gadget_id, created_at
        ) VALUES (?, ?, ?, ?, 'server_cloud', ?, ?, ?, 0, ?, ?)`
      )
      .run(
        `aul_${crypto.randomBytes(10).toString('hex')}`,
        prep.user.id,
        prep.modelRow.id,
        prep.taskType,
        upstream.data.promptTokens,
        upstream.data.completionTokens,
        creditsCharged,
        prep.gadgetId,
        now
      );

    const telemetryType =
      prep.taskType === 'compile_gadget'
        ? 'cloud_compile'
        : prep.taskType === 'nano_fallback'
          ? 'cloud_fallback'
          : 'master_escalation';
    db.sqlite
      .prepare(
        `INSERT INTO telemetry_events (
          user_id, event_type, count, estimated_usd_saved, latency_ms, gadget_id, day_utc, created_at
        ) VALUES (?, ?, 1, 0, 0, ?, ?, ?)`
      )
      .run(prep.user.id, telemetryType, prep.gadgetId, now.slice(0, 10), now);

    return {
      ok: true,
      data: {
        text: upstream.data.text,
        modelUsed: upstream.data.modelUsed,
        assignedModelId: prep.modelRow.id,
        usage: {
          promptTokens: upstream.data.promptTokens,
          completionTokens: upstream.data.completionTokens,
          creditsCharged,
          walletAfter,
        },
      },
    };
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return { ok: false, status: 402, code: err.code, error: err.message };
    }
    throw err;
  }
}
