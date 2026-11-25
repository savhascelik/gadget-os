import { readJson, writeJson } from './offlineVault';
import type {
  CreditTransaction,
  CreditWallet,
  RolePermissions,
  UserRole,
  UserSettings,
} from './types';

export const OFFLINE_WALLET_KEY = 'gadgetos:offline_wallet:v1';
export const OFFLINE_TX_KEY = 'gadgetos:offline_transactions:v1';
export const OFFLINE_SETTINGS_KEY = 'gadgetos:offline_settings:v1';

type WalletListener = (wallet: CreditWallet) => void;
const walletListeners = new Set<WalletListener>();

export function subscribeWalletUpdates(cb: WalletListener): () => void {
  walletListeners.add(cb);
  return () => {
    walletListeners.delete(cb);
  };
}

export function notifyWalletUpdated(wallet: CreditWallet): void {
  saveOfflineWallet(wallet);
  for (const fn of walletListeners) {
    try {
      fn(wallet);
    } catch {
      // Ignore listener failure
    }
  }
}

export function buildOfflinePermissions(role: UserRole): RolePermissions {
  const isVip = role === 'judge' || role === 'pro_user' || role === 'admin';
  const isRegistered = role !== 'guest';
  const initialBonus = role === 'judge' || role === 'admin' ? 10000 : isRegistered ? 250 : 25;
  return {
    role,
    can_run_local_nano: true,
    can_install_store_apps: true,
    can_compile: true,
    can_publish_store: isRegistered,
    can_use_carbon_models: isVip,
    max_gadgets: isVip ? 200 : isRegistered ? 50 : 20,
    initial_bonus_credits: initialBonus,
  };
}

export function readOfflineWallet(userId: string, role: UserRole): CreditWallet {
  const stored = readJson<CreditWallet | null>(OFFLINE_WALLET_KEY, null);
  if (stored && stored.userId === userId) return stored;
  const initial = buildOfflinePermissions(role).initial_bonus_credits;
  const fresh: CreditWallet = {
    userId,
    bonusCredits: initial,
    purchasedCredits: 0,
    totalBalance: initial,
    totalEarnedBonus: initial,
    totalPurchased: 0,
    totalSpent: 0,
    updatedAt: new Date().toISOString(),
  };
  writeJson(OFFLINE_WALLET_KEY, fresh);
  return fresh;
}

export function saveOfflineWallet(wallet: CreditWallet): void {
  writeJson(OFFLINE_WALLET_KEY, wallet);
}

export function readOfflineTransactions(): CreditTransaction[] {
  return readJson<CreditTransaction[]>(OFFLINE_TX_KEY, []);
}

export function appendOfflineTransaction(tx: CreditTransaction): void {
  const current = readOfflineTransactions();
  writeJson(OFFLINE_TX_KEY, [tx, ...current].slice(0, 30));
}

export function readOfflineSettings(): UserSettings {
  return readJson<UserSettings>(OFFLINE_SETTINGS_KEY, {});
}

export function saveOfflineSettings(settings: UserSettings): void {
  writeJson(OFFLINE_SETTINGS_KEY, settings);
}
