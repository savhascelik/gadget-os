import type { GadgetSpec } from '../ai/gadgetSpec';
import { env } from '../config/env';
import {
  buildOfflinePermissions,
  readOfflineSettings,
  readOfflineWallet,
} from './offlineWalletVault';
import type {
  CommunityMetrics,
  DesktopGadgetRecord,
  QuotaStatus,
  SessionState,
  SharedGadgetPayload,
  UserProfile,
  UserRole,
  WindowLayoutState,
} from './types';

export const SESSION_TOKEN_KEY = 'gadgetos:auth_token:v1';
export const OFFLINE_USER_KEY = 'gadgetos:offline_user:v1';
export const OFFLINE_GADGETS_KEY = 'gadgetos:offline_gadgets:v1';
export const OFFLINE_SHARED_KEY = 'gadgetos:offline_shared:v1';
export const OFFLINE_METRICS_KEY = 'gadgetos:offline_metrics:v1';
export const OFFLINE_VERSIONS_KEY = 'gadgetos:offline_versions:v1';
export const OFFLINE_PWA_SPECS_KEY = 'gadgetos:offline_pwa_specs:v1';

export const DEFAULT_SAVED_PER_LOCAL_RUN_USD = 0.0025;

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return base || 'gadget';
}

export function generateClientUnlistedToken(): string {
  const bytes = new Uint8Array(21);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  const b64 = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `s_${b64}`;
}

export function createDefaultWindowLayout(
  spec: GadgetSpec,
  index = 0,
  isOpen = false
): WindowLayoutState {
  const offset = (index % 4) * 28;
  return {
    x: 220 + offset,
    y: 64 + offset,
    width: spec.windowSize?.width ?? 680,
    height: spec.windowSize?.height ?? 520,
    isOpen,
    isMinimized: false,
    isMaximized: false,
    zIndex: 10 + index,
  };
}

export function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

export function getStoredSessionToken(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionToken(token: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    }
  } catch {
    // Ignore
  }
}

export function clearStoredSessionToken(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // Ignore
  }
}

export function buildOfflineQuota(role: UserRole, compilesUsedToday = 0): QuotaStatus {
  const perms = buildOfflinePermissions(role);
  if (!perms.can_compile) {
    return {
      role,
      dailyCompileLimit: 0,
      compilesUsedToday,
      compilesRemaining: 0,
      canCompile: false,
      dayUtc: todayUtc(),
    };
  }
  const limit = perms.can_use_carbon_models
    ? Math.max(env.dailyCompileQuotaGuest * 5, 100)
    : Math.max(env.dailyCompileQuotaGuest * 2, 40);
  const remaining = Math.max(0, limit - compilesUsedToday);
  return {
    role,
    dailyCompileLimit: limit,
    compilesUsedToday,
    compilesRemaining: remaining,
    canCompile: remaining > 0,
    dayUtc: todayUtc(),
  };
}

export function ensureOfflineSession(): SessionState {
  const existingUser = readJson<UserProfile | null>(OFFLINE_USER_KEY, null);
  const existingToken = getStoredSessionToken();
  const metrics = readOfflineMetrics();

  if (existingUser && existingToken) {
    return {
      token: existingToken,
      user: existingUser,
      quota: buildOfflineQuota(existingUser.role, metrics.cloudCompiles),
      permissions: buildOfflinePermissions(existingUser.role),
      wallet: readOfflineWallet(existingUser.id, existingUser.role),
      settings: readOfflineSettings(),
      backendOnline: false,
    };
  }

  const user: UserProfile = {
    id: `usr_local_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
    username: null,
    role: 'guest',
    email: null,
    displayName: 'Local Guest',
    avatarColor: '#10B981',
    createdAt: new Date().toISOString(),
  };
  const token = `offline_${crypto.randomUUID().replace(/-/g, '')}`;
  writeJson(OFFLINE_USER_KEY, user);
  setStoredSessionToken(token);

  return {
    token,
    user,
    quota: buildOfflineQuota('guest', metrics.cloudCompiles),
    permissions: buildOfflinePermissions('guest'),
    wallet: readOfflineWallet(user.id, 'guest'),
    settings: readOfflineSettings(),
    backendOnline: false,
  };
}

export function readOfflineMetrics(): CommunityMetrics {
  return readJson<CommunityMetrics>(OFFLINE_METRICS_KEY, {
    cloudCompiles: 0,
    onDeviceRuns: 0,
    cloudFallbacks: 0,
    masterEscalations: 0,
    estimatedUsdSaved: 0,
    sharedGadgets: 0,
  });
}

export function saveOfflineMetrics(metrics: CommunityMetrics): void {
  writeJson(OFFLINE_METRICS_KEY, metrics);
}

export function readOfflineGadgets(): DesktopGadgetRecord[] | null {
  return readJson<DesktopGadgetRecord[] | null>(OFFLINE_GADGETS_KEY, null);
}

export function saveOfflineGadgets(records: DesktopGadgetRecord[]): void {
  writeJson(OFFLINE_GADGETS_KEY, records);
}

export function readOfflineSharedMap(): Record<string, SharedGadgetPayload> {
  return readJson<Record<string, SharedGadgetPayload>>(OFFLINE_SHARED_KEY, {});
}

export function saveOfflineSharedMap(map: Record<string, SharedGadgetPayload>): void {
  writeJson(OFFLINE_SHARED_KEY, map);
}

export function wrapDefaultGadgetsForDesktop(
  defaultSpecs: GadgetSpec[],
  ownerId = 'local_owner'
): DesktopGadgetRecord[] {
  const now = new Date().toISOString();
  return defaultSpecs.map((spec, idx) => ({
    id: spec.id,
    ownerId,
    slug: spec.slug,
    shareSlug: null,
    isShared: false,
    visibility: 'private',
    unlistedToken: null,
    storeSlug: null,
    forkedFromSlug: null,
    title: spec.title,
    subtitle: spec.subtitle,
    iconName: spec.iconName,
    version: spec.version,
    spec,
    windowState: createDefaultWindowLayout(spec, idx, idx === 0),
    createdAt: now,
    updatedAt: now,
  }));
}

export function saveOfflinePwaGadgetCache(slug: string, record: DesktopGadgetRecord): void {
  const cache = readJson<Record<string, DesktopGadgetRecord>>(OFFLINE_PWA_SPECS_KEY, {});
  cache[slug] = record;
  cache[record.slug] = record;
  writeJson(OFFLINE_PWA_SPECS_KEY, cache);
}

export function readOfflinePwaGadgetCache(slug: string): DesktopGadgetRecord | null {
  const cache = readJson<Record<string, DesktopGadgetRecord>>(OFFLINE_PWA_SPECS_KEY, {});
  return cache[slug] ?? null;
}

export * from './offlineVersionVault';
export * from './offlineWalletVault';
