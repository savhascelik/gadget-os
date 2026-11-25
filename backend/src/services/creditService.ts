import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CreditTransaction, CreditWallet } from '../types.js';

export {
  calculateTokenCreditCost,
  getAiModelRow,
  listModelCatalogForPermissions,
  type RawAiModelRow,
  seedAiModels,
} from './aiModelCatalog.js';

export class InsufficientCreditsError extends Error {
  public readonly status = 402;
  public readonly code = 'INSUFFICIENT_CREDITS';
  public readonly required: number;
  public readonly available: number;

  constructor(required: number, available: number) {
    super(`Insufficient credits: required ${required.toFixed(2)}, available ${available.toFixed(2)}.`);
    this.name = 'InsufficientCreditsError';
    this.required = required;
    this.available = available;
  }
}

export function roundCredits(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function mapWalletRow(row: {
  user_id: string;
  bonus_credits: number;
  purchased_credits: number;
  total_earned_bonus: number;
  total_purchased: number;
  total_spent: number;
  updated_at: string;
}): CreditWallet {
  const bonus = roundCredits(Number(row.bonus_credits || 0));
  const purchased = roundCredits(Number(row.purchased_credits || 0));
  return {
    userId: row.user_id,
    bonusCredits: bonus,
    purchasedCredits: purchased,
    totalBalance: roundCredits(bonus + purchased),
    totalEarnedBonus: roundCredits(Number(row.total_earned_bonus || 0)),
    totalPurchased: roundCredits(Number(row.total_purchased || 0)),
    totalSpent: roundCredits(Number(row.total_spent || 0)),
    updatedAt: row.updated_at,
  };
}

export function ensureWallet(
  sqlite: DatabaseSync,
  userId: string,
  initialBonusCredits = 0,
  description = 'Initial workspace bonus credits'
): CreditWallet {
  const existing = sqlite
    .prepare(`SELECT * FROM credit_wallets WHERE user_id = ?`)
    .get(userId) as Parameters<typeof mapWalletRow>[0] | undefined;

  if (existing) {
    return mapWalletRow(existing);
  }

  const now = new Date().toISOString();
  const bonus = roundCredits(Math.max(0, initialBonusCredits));
  sqlite
    .prepare(
      `INSERT INTO credit_wallets (
        user_id, bonus_credits, purchased_credits, total_earned_bonus, total_purchased, total_spent, updated_at
      ) VALUES (?, ?, 0, ?, 0, 0, ?)`
    )
    .run(userId, bonus, bonus, now);

  if (bonus > 0) {
    const txId = `ctx_${crypto.randomBytes(10).toString('hex')}`;
    sqlite
      .prepare(
        `INSERT INTO credit_transactions (
          id, user_id, kind, amount, bonus_delta, purchased_delta, balance_after, description, model_id, created_at
        ) VALUES (?, ?, 'bonus_grant', ?, ?, 0, ?, ?, NULL, ?)`
      )
      .run(txId, userId, bonus, bonus, bonus, description, now);
  }

  const created = sqlite
    .prepare(`SELECT * FROM credit_wallets WHERE user_id = ?`)
    .get(userId) as Parameters<typeof mapWalletRow>[0];
  return mapWalletRow(created);
}

export function grantCredits(
  sqlite: DatabaseSync,
  userId: string,
  amount: number,
  bucket: 'bonus' | 'purchased',
  description: string
): CreditWallet {
  const cleanAmount = roundCredits(Math.max(0, amount));
  const wallet = ensureWallet(sqlite, userId, 0);
  if (cleanAmount <= 0) return wallet;

  const now = new Date().toISOString();
  const nextBonus = bucket === 'bonus' ? roundCredits(wallet.bonusCredits + cleanAmount) : wallet.bonusCredits;
  const nextPurchased =
    bucket === 'purchased' ? roundCredits(wallet.purchasedCredits + cleanAmount) : wallet.purchasedCredits;
  const nextEarnedBonus =
    bucket === 'bonus' ? roundCredits(wallet.totalEarnedBonus + cleanAmount) : wallet.totalEarnedBonus;
  const nextTotalPurchased =
    bucket === 'purchased' ? roundCredits(wallet.totalPurchased + cleanAmount) : wallet.totalPurchased;
  const balanceAfter = roundCredits(nextBonus + nextPurchased);

  sqlite
    .prepare(
      `UPDATE credit_wallets
       SET bonus_credits = ?, purchased_credits = ?, total_earned_bonus = ?, total_purchased = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(nextBonus, nextPurchased, nextEarnedBonus, nextTotalPurchased, now, userId);

  const txId = `ctx_${crypto.randomBytes(10).toString('hex')}`;
  sqlite
    .prepare(
      `INSERT INTO credit_transactions (
        id, user_id, kind, amount, bonus_delta, purchased_delta, balance_after, description, model_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
    )
    .run(
      txId,
      userId,
      bucket === 'bonus' ? 'bonus_grant' : 'purchase',
      cleanAmount,
      bucket === 'bonus' ? cleanAmount : 0,
      bucket === 'purchased' ? cleanAmount : 0,
      balanceAfter,
      description,
      now
    );

  return ensureWallet(sqlite, userId, 0);
}

export function adjustCreditsByAdmin(
  sqlite: DatabaseSync,
  params: { userId: string; delta: number; bucket: 'bonus' | 'purchased'; reason: string }
): { wallet: CreditWallet; deltaApplied: number } {
  const wallet = ensureWallet(sqlite, params.userId, 0);
  const rawDelta = roundCredits(params.delta);
  if (rawDelta === 0) return { wallet, deltaApplied: 0 };

  const now = new Date().toISOString();
  const nextBonus =
    params.bucket === 'bonus'
      ? roundCredits(Math.max(0, wallet.bonusCredits + rawDelta))
      : wallet.bonusCredits;
  const nextPurchased =
    params.bucket === 'purchased'
      ? roundCredits(Math.max(0, wallet.purchasedCredits + rawDelta))
      : wallet.purchasedCredits;

  const bonusDelta = roundCredits(nextBonus - wallet.bonusCredits);
  const purchasedDelta = roundCredits(nextPurchased - wallet.purchasedCredits);
  const deltaApplied = roundCredits(bonusDelta + purchasedDelta);

  const nextEarnedBonus =
    bonusDelta > 0 ? roundCredits(wallet.totalEarnedBonus + bonusDelta) : wallet.totalEarnedBonus;
  const nextTotalPurchased =
    purchasedDelta > 0
      ? roundCredits(wallet.totalPurchased + purchasedDelta)
      : wallet.totalPurchased;
  const balanceAfter = roundCredits(nextBonus + nextPurchased);

  sqlite
    .prepare(
      `UPDATE credit_wallets
       SET bonus_credits = ?, purchased_credits = ?, total_earned_bonus = ?, total_purchased = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(nextBonus, nextPurchased, nextEarnedBonus, nextTotalPurchased, now, params.userId);

  const txId = `ctx_${crypto.randomBytes(10).toString('hex')}`;
  sqlite
    .prepare(
      `INSERT INTO credit_transactions (
        id, user_id, kind, amount, bonus_delta, purchased_delta, balance_after, description, model_id, created_at
      ) VALUES (?, ?, 'admin_adjustment', ?, ?, ?, ?, ?, NULL, ?)`
    )
    .run(
      txId,
      params.userId,
      deltaApplied,
      bonusDelta,
      purchasedDelta,
      balanceAfter,
      `Admin adjustment: ${params.reason}`,
      now
    );

  return { wallet: ensureWallet(sqlite, params.userId, 0), deltaApplied };
}

export function spendCredits(
  sqlite: DatabaseSync,
  params: { userId: string; cost: number; description: string; modelId: string | null }
): CreditWallet {
  const cost = roundCredits(Math.max(0, params.cost));
  const wallet = ensureWallet(sqlite, params.userId, 0);
  if (cost === 0) return wallet;

  if (wallet.totalBalance + 1e-9 < cost) {
    throw new InsufficientCreditsError(cost, wallet.totalBalance);
  }

  // Dual-bucket spending rule: deduct bonus_credits first, then purchased_credits
  const fromBonus = roundCredits(Math.min(wallet.bonusCredits, cost));
  const fromPurchased = roundCredits(Math.max(0, cost - fromBonus));
  const nextBonus = roundCredits(Math.max(0, wallet.bonusCredits - fromBonus));
  const nextPurchased = roundCredits(Math.max(0, wallet.purchasedCredits - fromPurchased));
  const nextSpent = roundCredits(wallet.totalSpent + cost);
  const balanceAfter = roundCredits(nextBonus + nextPurchased);
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `UPDATE credit_wallets
       SET bonus_credits = ?, purchased_credits = ?, total_spent = ?, updated_at = ?
       WHERE user_id = ?`
    )
    .run(nextBonus, nextPurchased, nextSpent, now, params.userId);

  const txId = `ctx_${crypto.randomBytes(10).toString('hex')}`;
  sqlite
    .prepare(
      `INSERT INTO credit_transactions (
        id, user_id, kind, amount, bonus_delta, purchased_delta, balance_after, description, model_id, created_at
      ) VALUES (?, ?, 'ai_spend', ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      txId,
      params.userId,
      -cost,
      -fromBonus,
      -fromPurchased,
      balanceAfter,
      params.description,
      params.modelId,
      now
    );

  return ensureWallet(sqlite, params.userId, 0);
}

export function listRecentTransactions(
  sqlite: DatabaseSync,
  userId: string,
  limit = 25
): CreditTransaction[] {
  const rows = sqlite
    .prepare(`SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`)
    .all(userId, limit) as Array<{
    id: string;
    user_id: string;
    kind: CreditTransaction['kind'];
    amount: number;
    bonus_delta: number;
    purchased_delta: number;
    balance_after: number;
    description: string;
    model_id: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    kind: r.kind,
    amount: roundCredits(r.amount),
    bonusDelta: roundCredits(r.bonus_delta),
    purchasedDelta: roundCredits(r.purchased_delta),
    balanceAfter: roundCredits(r.balance_after),
    description: r.description,
    modelId: r.model_id,
    createdAt: r.created_at,
  }));
}
