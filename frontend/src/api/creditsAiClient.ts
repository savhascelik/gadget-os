import { env } from '../config/env';
import { apiRequest, type ApiError } from './httpClient';
import {
  appendOfflineTransaction, buildOfflinePermissions, ensureOfflineSession,
  notifyWalletUpdated, readOfflineTransactions, readOfflineWallet,
} from './offlineVault';
import type { AiModelCatalogItem, CreditTransaction, CreditWallet, RolePermissions } from './types';

export const CLOUD_JOB_PROGRESS_EVENT = 'gadgetos:cloud-job-progress';

export interface CloudJobProgressInfo {
  phase: 'running' | 'completed' | 'failed';
  jobId: string;
  assignedModelId: string;
  stageMessage: string;
  elapsedMs: number;
}

export interface CreditsOverviewPayload {
  wallet: CreditWallet;
  transactions: CreditTransaction[];
  models: AiModelCatalogItem[];
  permissions: RolePermissions;
}

export interface ServerCloudAiRequest {
  taskType:
    | 'compile_gadget'
    | 'compile_gadget_code'
    | 'master_task'
    | 'code_mode'
    | 'generate_svg_icon'
    | 'nano_fallback';
  systemInstruction?: string;
  prompt: string;
  responseJsonSchema?: Record<string, unknown>;
  inlineImage?: { mimeType: string; data: string };
  gadgetId?: string;
}

export interface ServerCloudAiResponse {
  text: string;
  modelUsed: string;
  assignedModelId?: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    creditsCharged: number;
    walletAfter: CreditWallet;
  };
}

interface EnqueuedAiJobResponse {
  jobId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  assignedModelId: string;
  stageMessage: string;
  pollIntervalMs?: number;
  elapsedMs?: number;
  result?: ServerCloudAiResponse;
  error?: string;
  code?: string;
}

function emitCloudJobProgress(detail: CloudJobProgressInfo): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent<CloudJobProgressInfo>(CLOUD_JOB_PROGRESS_EVENT, { detail }));
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildOfflineModelCatalog(permissions: RolePermissions): AiModelCatalogItem[] {
  return [
    {
      id: 'gemini-nano-local',
      displayName: 'Chrome Built-in Gemini Nano (3B Local)',
      tier: 'local_free',
      creditsPer1kInput: 0,
      creditsPer1kOutput: 0,
      minCharge: 0,
      requiresCarbonPermission: false,
      unlockedForUser: true,
      serverSponsoredAvailable: true,
    },
    {
      id: env.fallbackModel,
      displayName: `${env.fallbackModel} (Hybrid Safety Net)`,
      tier: 'standard_cloud',
      creditsPer1kInput: 0.4,
      creditsPer1kOutput: 1.2,
      minCharge: 0.5,
      requiresCarbonPermission: false,
      unlockedForUser: true,
      serverSponsoredAvailable: false,
    },
    {
      id: env.architectModel === 'carbon-architect' ? 'gemini-3.8-flash' : env.architectModel,
      displayName: 'Gemini 3.8 Flash (Cloud Master)',
      tier: 'standard_cloud',
      creditsPer1kInput: 1.2,
      creditsPer1kOutput: 3.6,
      minCharge: 1.5,
      requiresCarbonPermission: false,
      unlockedForUser: true,
      serverSponsoredAvailable: false,
    },
    {
      id: 'carbon-architect',
      displayName: 'Carbon Ultra Architect (VIP / Judge Tier)',
      tier: 'carbon_vip',
      creditsPer1kInput: 3.0,
      creditsPer1kOutput: 9.0,
      minCharge: 4.0,
      requiresCarbonPermission: true,
      unlockedForUser: permissions.can_use_carbon_models,
      serverSponsoredAvailable: false,
    },
  ];
}

export async function fetchCreditsOverview(): Promise<CreditsOverviewPayload> {
  try {
    const res = await apiRequest<CreditsOverviewPayload>('/credits');
    notifyWalletUpdated(res.wallet);
    return res;
  } catch {
    const sess = ensureOfflineSession();
    const permissions = sess.permissions ?? buildOfflinePermissions(sess.user.role);
    const wallet = readOfflineWallet(sess.user.id, sess.user.role);
    return {
      wallet,
      transactions: readOfflineTransactions(),
      models: buildOfflineModelCatalog(permissions),
      permissions,
    };
  }
}

let lastOnDeviceMeterAtMs = 0;

export async function meterClientUsage(params: {
  source: 'on_device' | 'on_device_run';
  modelId?: string;
  taskType?: string;
  promptTokens?: number;
  completionTokens?: number;
  gadgetId?: string;
  latencyMs?: number;
}): Promise<{ charged: number; creditsSaved: number; wallet: CreditWallet }> {
  const nowMs = Date.now();
  if (nowMs - lastOnDeviceMeterAtMs < 4000) {
    const sess = ensureOfflineSession();
    const wallet = readOfflineWallet(sess.user.id, sess.user.role);
    return { charged: 0, creditsSaved: 0.6, wallet };
  }
  lastOnDeviceMeterAtMs = nowMs;

  const safePayload = {
    ...params,
    source: params.source === 'on_device_run' ? ('on_device_run' as const) : ('on_device' as const),
    modelId: 'gemini-nano-local',
  };
  try {
    const res = await apiRequest<{ charged: number; creditsSaved: number; wallet: CreditWallet }>(
      '/credits/meter-client-usage',
      { method: 'POST', body: JSON.stringify(safePayload) }
    );
    notifyWalletUpdated(res.wallet);
    return res;
  } catch {
    const sess = ensureOfflineSession();
    const wallet = readOfflineWallet(sess.user.id, sess.user.role);
    appendOfflineTransaction({
      id: `ctx_${crypto.randomUUID().slice(0, 12)}`,
      userId: sess.user.id,
      kind: 'on_device_free',
      amount: 0,
      bonusDelta: 0,
      purchasedDelta: 0,
      balanceAfter: wallet.totalBalance,
      description: 'Local Gemini Nano run ($0.00)',
      modelId: 'gemini-nano-local',
      createdAt: new Date().toISOString(),
    });
    notifyWalletUpdated(wallet);
    return { charged: 0, creditsSaved: 0.6, wallet };
  }
}

export async function fetchAiModelCatalog(): Promise<AiModelCatalogItem[]> {
  try {
    const res = await apiRequest<{ models: AiModelCatalogItem[] }>('/ai/models');
    return res.models;
  } catch {
    const sess = ensureOfflineSession();
    return buildOfflineModelCatalog(sess.permissions ?? buildOfflinePermissions(sess.user.role));
  }
}

export async function callServerCloudAi(
  payload: ServerCloudAiRequest
): Promise<ServerCloudAiResponse> {
  const cleanPayload: Record<string, unknown> = { ...payload };
  delete cleanPayload.modelId;

  const enqueued = await apiRequest<EnqueuedAiJobResponse>(
    '/ai/jobs',
    { method: 'POST', body: JSON.stringify(cleanPayload) },
    20000
  );

  if (enqueued.status === 'succeeded' && enqueued.result) {
    if (enqueued.result.usage?.walletAfter) {
      notifyWalletUpdated(enqueued.result.usage.walletAfter);
    }
    return enqueued.result;
  }

  const jobId = enqueued.jobId;
  const startedMs = Date.now();
  let intervalMs = Math.min(Math.max(enqueued.pollIntervalMs ?? 1500, 15), 4000);
  let transientErrors = 0;

  emitCloudJobProgress({
    phase: 'running',
    jobId,
    assignedModelId: enqueued.assignedModelId,
    stageMessage: enqueued.stageMessage || `Queued for ${enqueued.assignedModelId}`,
    elapsedMs: 0,
  });

  while (true) {
    await sleepMs(intervalMs);
    let poll: EnqueuedAiJobResponse;
    try {
      poll = await apiRequest<EnqueuedAiJobResponse>(
        `/ai/jobs/${encodeURIComponent(jobId)}`,
        { method: 'GET' },
        15000
      );
      transientErrors = 0;
    } catch (pollErr) {
      const status = (pollErr as ApiError)?.status;
      if (status === 401 || status === 403 || status === 404) {
        throw pollErr;
      }
      transientErrors += 1;
      if (transientErrors >= 4) {
        throw pollErr;
      }
      continue;
    }

    const elapsedMs = poll.elapsedMs ?? Date.now() - startedMs;
    if (poll.status === 'succeeded' && poll.result) {
      emitCloudJobProgress({
        phase: 'completed',
        jobId,
        assignedModelId: poll.assignedModelId,
        stageMessage: poll.stageMessage,
        elapsedMs,
      });
      if (poll.result.usage?.walletAfter) {
        notifyWalletUpdated(poll.result.usage.walletAfter);
      }
      return poll.result;
    }

    if (poll.status === 'failed') {
      emitCloudJobProgress({
        phase: 'failed',
        jobId,
        assignedModelId: poll.assignedModelId,
        stageMessage: poll.stageMessage,
        elapsedMs,
      });
      const err = new Error(poll.error || 'Cloud AI job failed.') as ApiError;
      err.code = poll.code || 'UPSTREAM_AI_ERROR';
      err.status = poll.code === 'INSUFFICIENT_CREDITS' ? 402 : 502;
      throw err;
    }

    intervalMs = Math.min(Math.max(poll.pollIntervalMs ?? intervalMs, 15), 4000);
    emitCloudJobProgress({
      phase: 'running',
      jobId,
      assignedModelId: poll.assignedModelId,
      stageMessage: poll.stageMessage,
      elapsedMs,
    });
  }
}

export const creditsAiClient = {
  fetchCreditsOverview,
  meterClientUsage,
  fetchAiModelCatalog,
  callServerCloudAi,
};
