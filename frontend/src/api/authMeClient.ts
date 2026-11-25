import { apiRequest } from './httpClient';
import {
  appendOfflineTransaction,
  buildOfflinePermissions,
  buildOfflineQuota,
  clearStoredSessionToken,
  ensureOfflineSession,
  getStoredSessionToken,
  notifyWalletUpdated,
  OFFLINE_USER_KEY,
  readOfflineMetrics,
  readOfflineSettings,
  readOfflineWallet,
  saveOfflineSettings,
  setStoredSessionToken,
  writeJson,
} from './offlineVault';
import { hydrateSessionFromBundle, sessionTelemetryClient } from './sessionTelemetryClient';
import type {
  CreditWallet,
  QuotaStatus,
  RolePermissions,
  SessionState,
  UserProfile,
  UserSettings,
} from './types';

interface AuthApiPayload {
  token: string;
  user: UserProfile;
  quota: QuotaStatus;
  permissions: RolePermissions;
  wallet: CreditWallet;
  settings: UserSettings;
  upgraded?: boolean;
}

export async function registerAccount(params: {
  username?: string;
  email: string;
  password: string;
  displayName?: string;
}): Promise<SessionState> {
  try {
    const data = await apiRequest<AuthApiPayload>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return hydrateSessionFromBundle(data);
  } catch (err) {
    const status = (err as Error & { status?: number }).status;
    if (status && status >= 400 && status < 500) throw err;

    const current = ensureOfflineSession();
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanUser = (params.username?.trim() || cleanEmail.split('@')[0] || 'creator').slice(0, 28);
    const now = new Date().toISOString();
    const starterBonus = buildOfflinePermissions('free_user').initial_bonus_credits;
    const user: UserProfile = {
      ...current.user,
      username: cleanUser,
      email: cleanEmail,
      role: 'free_user',
      displayName: params.displayName?.trim() || cleanUser,
      avatarColor: '#10B981',
    };
    const wallet: CreditWallet = {
      userId: user.id,
      bonusCredits: starterBonus,
      purchasedCredits: 0,
      totalBalance: starterBonus,
      totalEarnedBonus: starterBonus,
      totalPurchased: 0,
      totalSpent: 0,
      updatedAt: now,
    };
    writeJson(OFFLINE_USER_KEY, user);
    notifyWalletUpdated(wallet);
    appendOfflineTransaction({
      id: `ctx_${crypto.randomUUID().slice(0, 12)}`,
      userId: user.id,
      kind: 'bonus_grant',
      amount: starterBonus,
      bonusDelta: starterBonus,
      purchasedDelta: 0,
      balanceAfter: starterBonus,
      description: 'Account signup starter bonus',
      modelId: null,
      createdAt: now,
    });
    return {
      token: current.token,
      user,
      quota: buildOfflineQuota('free_user', readOfflineMetrics().cloudCompiles),
      permissions: buildOfflinePermissions('free_user'),
      wallet,
      settings: readOfflineSettings(),
      backendOnline: false,
    };
  }
}

export async function loginAccount(params: {
  identifier: string;
  password: string;
}): Promise<SessionState> {
  try {
    const data = await apiRequest<AuthApiPayload>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return hydrateSessionFromBundle(data);
  } catch (err) {
    const status = (err as Error & { status?: number }).status;
    if (status && status >= 400 && status < 500) throw err;

    const cleanId = params.identifier.trim();
    const isEmail = cleanId.includes('@');
    const username = isEmail ? cleanId.split('@')[0] : cleanId;
    const user: UserProfile = {
      id: `usr_local_${username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'member'}`,
      username,
      role: 'free_user',
      email: isEmail ? cleanId.toLowerCase() : `${username}@local.test`,
      displayName: username,
      avatarColor: '#10B981',
      createdAt: new Date().toISOString(),
    };
    const token = `offline_login_${crypto.randomUUID().replace(/-/g, '')}`;
    writeJson(OFFLINE_USER_KEY, user);
    setStoredSessionToken(token);
    const wallet = readOfflineWallet(user.id, 'free_user');
    notifyWalletUpdated(wallet);
    return {
      token,
      user,
      quota: buildOfflineQuota('free_user', readOfflineMetrics().cloudCompiles),
      permissions: buildOfflinePermissions('free_user'),
      wallet,
      settings: readOfflineSettings(),
      backendOnline: false,
    };
  }
}

export async function logoutAccount(): Promise<SessionState> {
  try {
    await apiRequest<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
  } catch {
    // Proceed with local cleanup
  }
  clearStoredSessionToken();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(OFFLINE_USER_KEY);
    }
  } catch {
    // Ignore
  }
  return sessionTelemetryClient.initSession();
}

export async function redeemJudgeInvite(code: string): Promise<SessionState> {
  const trimmedCode = code.trim();
  if (!trimmedCode) {
    throw new Error('A valid Judge invite code is required.');
  }
  const existingToken = getStoredSessionToken();
  try {
    const data = await apiRequest<AuthApiPayload>('/auth/judge-invite', {
      method: 'POST',
      body: JSON.stringify({ code: trimmedCode, existingToken }),
    });
    return hydrateSessionFromBundle(data);
  } catch (err) {
    const status = (err as Error & { status?: number }).status;
    if (status && status >= 400 && status < 500) throw err;

    const now = new Date().toISOString();
    const suffix = Math.random().toString(16).slice(2, 6).toUpperCase();
    const judgeBonus = buildOfflinePermissions('judge').initial_bonus_credits;
    const user: UserProfile = {
      id: `usr_judge_${suffix.toLowerCase()}`,
      username: null,
      role: 'judge',
      email: null,
      displayName: `Judge VIP #${suffix}`,
      avatarColor: '#F59E0B',
      createdAt: now,
    };
    const token = `offline_judge_${crypto.randomUUID().replace(/-/g, '')}`;
    const wallet: CreditWallet = {
      userId: user.id,
      bonusCredits: judgeBonus,
      purchasedCredits: 0,
      totalBalance: judgeBonus,
      totalEarnedBonus: judgeBonus,
      totalPurchased: 0,
      totalSpent: 0,
      updatedAt: now,
    };
    writeJson(OFFLINE_USER_KEY, user);
    setStoredSessionToken(token);
    notifyWalletUpdated(wallet);
    appendOfflineTransaction({
      id: `ctx_${crypto.randomUUID().slice(0, 12)}`,
      userId: user.id,
      kind: 'bonus_grant',
      amount: judgeBonus,
      bonusDelta: judgeBonus,
      purchasedDelta: 0,
      balanceAfter: judgeBonus,
      description: 'Judge VIP invite grant',
      modelId: null,
      createdAt: now,
    });
    return {
      token,
      user,
      quota: buildOfflineQuota('judge', readOfflineMetrics().cloudCompiles),
      permissions: buildOfflinePermissions('judge'),
      wallet,
      settings: readOfflineSettings(),
      backendOnline: false,
    };
  }
}

export async function fetchMe(): Promise<SessionState> {
  const token = getStoredSessionToken() ?? '';
  try {
    const data = await apiRequest<Omit<AuthApiPayload, 'token'>>('/me');
    return hydrateSessionFromBundle({ ...data, token });
  } catch {
    return ensureOfflineSession();
  }
}

export async function updateMySettings(
  patch: Partial<UserSettings> & { displayName?: string; avatarColor?: string }
): Promise<SessionState> {
  const mergedLocal: UserSettings = { ...readOfflineSettings(), ...patch };
  saveOfflineSettings(mergedLocal);
  const token = getStoredSessionToken() ?? '';
  try {
    const data = await apiRequest<Omit<AuthApiPayload, 'token'>>('/me/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    return hydrateSessionFromBundle({ ...data, token });
  } catch {
    const current = ensureOfflineSession();
    return { ...current, settings: mergedLocal };
  }
}

export const updateMeSettings = updateMySettings;

export const authMeClient = {
  registerAccount,
  loginAccount,
  logoutAccount,
  redeemJudgeInvite,
  fetchMe,
  updateMySettings,
  updateMeSettings,
};
