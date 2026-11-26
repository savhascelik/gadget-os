import crypto from 'node:crypto';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { PreparedCloudExecution } from './aiJobService.js';
import {
  callCarbonOpenAiCompatible,
  callFirebaseAiLogicGenerateContent,
  callServerGeminiGenerateContent,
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
  let upstream: { ok: true; data: UpstreamAiResult } | { ok: false; status: number } = {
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
      prep.inlineImage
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
            prep.inlineImage
          )
        : await callFirebaseAiLogicGenerateContent(
            fetchImpl,
            cfg,
            candidateModel,
            prep.systemInstruction,
            prep.prompt,
            prep.responseJsonSchema,
            prep.inlineImage,
            prep.taskType === 'nano_fallback' || prep.taskType === 'generate_svg_icon'
          );

      if (upstream.ok) break;
      if (upstream.status !== 429 && upstream.status !== 500 && upstream.status !== 503) break;
    }
  }

  if (!upstream.ok) {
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
