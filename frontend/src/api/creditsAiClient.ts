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
  taskType: 'compile_gadget' | 'master_task' | 'code_mode' | 'generate_svg_icon';
  modelId?: string;
  systemInstruction?: string;
  prompt: string;
  responseJsonSchema?: Record<string, unknown>;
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
  source: 'on_device' | 'on_device_run' | 'in_cloud' | 'cloud_master';
  modelId?: string;
  taskType?: string;
  promptTokens?: number;
  completionTokens?: number;
  gadgetId?: string;
  latencyMs?: number;
}): Promise<{ charged: number; creditsSaved: number; wallet: CreditWallet }> {
  try {
    const res = await apiRequest<{ charged: number; creditsSaved: number; wallet: CreditWallet }>(
      '/credits/meter-client-usage',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
    notifyWalletUpdated(res.wallet);
    return res;
  } catch {
    const sess = ensureOfflineSession();
    const wallet = readOfflineWallet(sess.user.id, sess.user.role);
    const now = new Date().toISOString();
    const isFree =
      params.source === 'on_device' ||
      params.source === 'on_device_run' ||
      params.modelId === 'gemini-nano-local';

    if (isFree) {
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

    const cost = Math.min(wallet.totalBalance, params.source === 'cloud_master' ? 2.5 : 0.8);
    const fromBonus = Math.min(wallet.bonusCredits, cost);
    const fromPurchased = Number((cost - fromBonus).toFixed(4));
    const nextWallet: CreditWallet = {
      ...wallet,
      bonusCredits: Number((wallet.bonusCredits - fromBonus).toFixed(4)),
      purchasedCredits: Number((wallet.purchasedCredits - fromPurchased).toFixed(4)),
      totalBalance: Number((wallet.totalBalance - cost).toFixed(4)),
      totalSpent: Number((wallet.totalSpent + cost).toFixed(4)),
      updatedAt: now,
    };
    appendOfflineTransaction({
      id: `ctx_${crypto.randomUUID().slice(0, 12)}`,
      userId: sess.user.id,
      kind: 'ai_spend',
      amount: -cost,
      bonusDelta: -fromBonus,
      purchasedDelta: -fromPurchased,
      balanceAfter: nextWallet.totalBalance,
      description: `Client cloud AI (${params.modelId ?? env.architectModel})`,
      modelId: params.modelId ?? env.architectModel,
      createdAt: now,
    });
    notifyWalletUpdated(nextWallet);
    return { charged: cost, creditsSaved: 0, wallet: nextWallet };
  }
}

export async function grantDemoCreditPack(
  bucket: 'purchased' | 'bonus' = 'purchased',
  amount = 100
): Promise<{ granted: number; bucket: 'purchased' | 'bonus'; wallet: CreditWallet }> {
  try {
    const res = await apiRequest<{
      granted: number;
      bucket: 'purchased' | 'bonus';
      wallet: CreditWallet;
    }>('/credits/grant-demo-pack', {
      method: 'POST',
      body: JSON.stringify({ bucket, amount }),
    });
    notifyWalletUpdated(res.wallet);
    return res;
  } catch {
    const sess = ensureOfflineSession();
    const prev = readOfflineWallet(sess.user.id, sess.user.role);
    const now = new Date().toISOString();
    const bonusDelta = bucket === 'bonus' ? amount : 0;
    const purchasedDelta = bucket === 'purchased' ? amount : 0;
    const nextWallet: CreditWallet = {
      ...prev,
      bonusCredits: Number((prev.bonusCredits + bonusDelta).toFixed(4)),
      purchasedCredits: Number((prev.purchasedCredits + purchasedDelta).toFixed(4)),
      totalBalance: Number((prev.totalBalance + amount).toFixed(4)),
      totalEarnedBonus: Number((prev.totalEarnedBonus + bonusDelta).toFixed(4)),
      totalPurchased: Number((prev.totalPurchased + purchasedDelta).toFixed(4)),
      updatedAt: now,
    };
    appendOfflineTransaction({
      id: `ctx_${crypto.randomUUID().slice(0, 12)}`,
      userId: sess.user.id,
      kind: bucket === 'purchased' ? 'purchase' : 'bonus_grant',
      amount,
      bonusDelta,
      purchasedDelta,
      balanceAfter: nextWallet.totalBalance,
      description:
        bucket === 'purchased' ? 'Purchased credit pack top-up' : 'Promotional bonus credit grant',
      modelId: null,
      createdAt: now,
    });
    notifyWalletUpdated(nextWallet);
    return { granted: amount, bucket, wallet: nextWallet };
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
    30000
  );
  if (res.usage?.walletAfter) {
    notifyWalletUpdated(res.usage.walletAfter);
  }
  return res;
}

export const creditsAiClient = {
  fetchCreditsOverview,
  meterClientUsage,
  grantDemoCreditPack,
  fetchAiModelCatalog,
  callServerCloudAi,
};
