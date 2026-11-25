import { apiRequest } from './httpClient';
import {
  buildOfflinePermissions,
  buildOfflineQuota,
  DEFAULT_SAVED_PER_LOCAL_RUN_USD,
  ensureOfflineSession,
  getStoredSessionToken,
  notifyWalletUpdated,
  OFFLINE_USER_KEY,
  readOfflineMetrics,
  readOfflineSettings,
  readOfflineWallet,
  saveOfflineMetrics,
  saveOfflineSettings,
  setStoredSessionToken,
  writeJson,
} from './offlineVault';
import type {
  CommunityMetrics,
  CreditWallet,
  QuotaStatus,
  RolePermissions,
  SessionState,
  UserProfile,
  UserSettings,
} from './types';

interface AuthBundleResponse {
  token: string;
  user: UserProfile;
  quota: QuotaStatus;
  permissions?: RolePermissions;
  wallet?: CreditWallet;
  settings?: UserSettings;
}

export function hydrateSessionFromBundle(data: AuthBundleResponse): SessionState {
  setStoredSessionToken(data.token);
  writeJson(OFFLINE_USER_KEY, data.user);
  if (data.wallet) notifyWalletUpdated(data.wallet);
  if (data.settings) saveOfflineSettings(data.settings);
  return {
    token: data.token,
    user: data.user,
    quota: data.quota,
    permissions: data.permissions ?? buildOfflinePermissions(data.user.role),
    wallet: data.wallet ?? readOfflineWallet(data.user.id, data.user.role),
    settings: data.settings ?? readOfflineSettings(),
    backendOnline: true,
  };
}

export const sessionTelemetryClient = {
  async initSession(): Promise<SessionState> {
    const existingToken = getStoredSessionToken();
    try {
      const data = await apiRequest<AuthBundleResponse & { restored: boolean }>('/auth/session', {
        method: 'POST',
        body: JSON.stringify(existingToken ? { token: existingToken } : {}),
      });
      return hydrateSessionFromBundle(data);
    } catch {
      return ensureOfflineSession();
    }
  },

  async loginAsJudge(displayName = 'Hackathon Judge'): Promise<SessionState> {
    try {
      const data = await apiRequest<AuthBundleResponse>('/auth/judge', {
        method: 'POST',
        body: JSON.stringify({ displayName }),
      });
      return hydrateSessionFromBundle(data);
    } catch {
      const metrics = readOfflineMetrics();
      const user: UserProfile = {
        id: `usr_judge_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`,
        username: null,
        role: 'judge',
        email: null,
        displayName,
        avatarColor: '#F59E0B',
        createdAt: new Date().toISOString(),
      };
      const token = `offline_judge_${crypto.randomUUID().replace(/-/g, '')}`;
      writeJson(OFFLINE_USER_KEY, user);
      setStoredSessionToken(token);
      const wallet = readOfflineWallet(user.id, 'judge');
      notifyWalletUpdated(wallet);
      return {
        token,
        user,
        quota: buildOfflineQuota('judge', metrics.cloudCompiles),
        permissions: buildOfflinePermissions('judge'),
        wallet,
        settings: readOfflineSettings(),
        backendOnline: false,
      };
    }
  },

  async claimWorkspace(params: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<SessionState> {
    try {
      const data = await apiRequest<AuthBundleResponse>('/auth/claim', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      return hydrateSessionFromBundle(data);
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status && status >= 400 && status < 500) throw err;
      const session = ensureOfflineSession();
      const nextRole = session.user.role === 'judge' ? 'judge' : 'member';
      const updatedUser: UserProfile = {
        ...session.user,
        username: session.user.username ?? params.email.split('@')[0],
        role: nextRole,
        email: params.email.trim().toLowerCase(),
        displayName: params.displayName?.trim() || params.email.split('@')[0],
      };
      writeJson(OFFLINE_USER_KEY, updatedUser);
      const wallet = readOfflineWallet(updatedUser.id, nextRole);
      return {
        ...session,
        user: updatedUser,
        quota: buildOfflineQuota(nextRole, readOfflineMetrics().cloudCompiles),
        permissions: buildOfflinePermissions(nextRole),
        wallet,
        backendOnline: false,
      };
    }
  },

  async recordTelemetry(payload: {
    eventType: 'cloud_compile' | 'on_device_run' | 'cloud_fallback' | 'master_escalation';
    latencyMs?: number;
    gadgetId?: string;
  }): Promise<{ metrics: CommunityMetrics; quota?: QuotaStatus }> {
    const localMetrics = readOfflineMetrics();
    const updatedLocal: CommunityMetrics = {
      ...localMetrics,
      cloudCompiles: localMetrics.cloudCompiles + (payload.eventType === 'cloud_compile' ? 1 : 0),
      onDeviceRuns: localMetrics.onDeviceRuns + (payload.eventType === 'on_device_run' ? 1 : 0),
      cloudFallbacks: localMetrics.cloudFallbacks + (payload.eventType === 'cloud_fallback' ? 1 : 0),
      masterEscalations:
        localMetrics.masterEscalations + (payload.eventType === 'master_escalation' ? 1 : 0),
      estimatedUsdSaved: Number(
        (
          localMetrics.estimatedUsdSaved +
          (payload.eventType === 'on_device_run' ? DEFAULT_SAVED_PER_LOCAL_RUN_USD : 0)
        ).toFixed(4)
      ),
    };
    saveOfflineMetrics(updatedLocal);
    try {
      return await apiRequest<{ metrics: CommunityMetrics; quota: QuotaStatus }>(
        '/telemetry/record',
        { method: 'POST', body: JSON.stringify(payload) }
      );
    } catch {
      return { metrics: updatedLocal };
    }
  },

  async fetchCommunityMetrics(): Promise<CommunityMetrics> {
    try {
      const health = await apiRequest<{ metrics: CommunityMetrics }>('/health');
      return health.metrics;
    } catch {
      return readOfflineMetrics();
    }
  },
};
