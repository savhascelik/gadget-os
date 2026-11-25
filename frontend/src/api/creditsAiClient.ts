import { env } from '../config/env';
import { apiRequest } from './httpClient';
import {
  appendOfflineTransaction,
  buildOfflinePermissions,
  ensureOfflineSession,
  notifyWalletUpdated,
  readOfflineTransactions,
  readOfflineWallet,
} from './offlineVault';
import type {
  AiModelCatalogItem,
  CreditTransaction,
  CreditWallet,
  RolePermissions,
} from './types';

export interface CreditsOverviewPayload {
  wallet: CreditWallet;
  transactions: CreditTransaction[];
  models: AiModelCatalogItem[];
  permissions: RolePermissions;
}

export interface ServerCloudAiRequest {
  taskType:
    | 'compile_gadget'
    | 'master_task'
    | 'code_mode'
    | 'generate_svg_icon'
    | 'nano_fallback';
  modelId?: string;
  systemInstruction?: string;
  prompt: string;
  responseJsonSchema?: Record<string, unknown>;
  inlineImage?: { mimeType: string; data: string };
  gadgetId?: string;
}

export interface ServerCloudAiResponse {
  text: string;
  modelUsed: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    creditsCharged: number;
    walletAfter: CreditWallet;
  };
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

export async function meterClientUsage(params: {
  source: 'on_device' | 'on_device_run';
  modelId?: string;
  taskType?: string;
  promptTokens?: number;
  completionTokens?: number;
  gadgetId?: string;
  latencyMs?: number;
}): Promise<{ charged: number; creditsSaved: number; wallet: CreditWallet }> {
  const safePayload = {
    ...params,
    source: params.source === 'on_device_run' ? ('on_device_run' as const) : ('on_device' as const),
    modelId: 'gemini-nano-local',
  };
  try {
    const res = await apiRequest<{ charged: number; creditsSaved: number; wallet: CreditWallet }>(
      '/credits/meter-client-usage',
      {
        method: 'POST',
        body: JSON.stringify(safePayload),
      }
    );
    notifyWalletUpdated(res.wallet);
    return res;
  } catch {
    const sess = ensureOfflineSession();
    const wallet = readOfflineWallet(sess.user.id, sess.user.role);
    const now = new Date().toISOString();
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
      createdAt: now,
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
  const res = await apiRequest<ServerCloudAiResponse>(
    '/ai/cloud',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    180000
  );
  if (res.usage?.walletAfter) {
    notifyWalletUpdated(res.usage.walletAfter);
  }
  return res;
}

export const creditsAiClient = {
  fetchCreditsOverview,
  meterClientUsage,
  fetchAiModelCatalog,
  callServerCloudAi,
};
