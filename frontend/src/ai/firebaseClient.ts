import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  type AI,
  type GenerativeModel,
  type HybridParams,
  type ModelParams,
} from 'firebase/ai';
import { env as baseFrontendEnv, isFirebaseConfigured, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';

export const APPCHECK_DEBUG_TOKEN_STORAGE_KEY = 'gadgetos:appcheck_debug_token:v1';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getOrCreateLocalAppCheckDebugToken(explicitToken?: string): string {
  const fallbackUuid = '8f4e2a90-7b3d-4c1a-9e8f-5d6c7b8a9e01';
  const candidateOverride =
    explicitToken?.trim() || baseFrontendEnv.firebase.appCheckDebugToken?.trim() || '';

  if (candidateOverride && UUID_PATTERN.test(candidateOverride)) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY, candidateOverride);
      }
    } catch {
      // Ignore storage errors
    }
    return candidateOverride;
  }

  try {
    if (typeof localStorage === 'undefined') return fallbackUuid;
    const existing = localStorage.getItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY)?.trim();
    if (existing && UUID_PATTERN.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : fallbackUuid;
    localStorage.setItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY, generated);
    return generated;
  } catch {
    return fallbackUuid;
  }
}

export const OPEN_NANO_GUIDE_EVENT = 'gadgetos:open-nano-guide';

export function dispatchOpenNanoFlagsGuide(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OPEN_NANO_GUIDE_EVENT));
  }
}

export class CloudCredentialsRequiredError extends Error {
  public readonly code: string = 'CLOUD_CREDENTIALS_REQUIRED';

  constructor(message?: string) {
    super(
      message ??
        'Cloud Master requires an authenticated Backend Cloud AI session (/api/v1/ai/cloud).'
    );
    this.name = 'CloudCredentialsRequiredError';
  }
}

export class LocalNanoSetupRequiredError extends CloudCredentialsRequiredError {
  public override readonly code = 'LOCAL_NANO_SETUP_REQUIRED';

  constructor(message?: string) {
    super(
      message ??
        'Local Gemini Nano is not enabled in this browser. Enable the 3 Chrome Prompt API flags for $0.00 local execution, or sign in (or open your Judge VIP link) to run via the Hybrid Cloud Safety Net.'
    );
    this.name = 'LocalNanoSetupRequiredError';
  }
}

export interface GenerativeModelProvider {
  getModel(params: ModelParams | HybridParams, cfg: FrontendEnv): GenerativeModel;
}

let cachedApp: FirebaseApp | null = null;
let cachedAppCheck: AppCheck | null = null;
let cachedAI: AI | null = null;
let cachedCredentialsSignature: string | null = null;
let customModelProvider: GenerativeModelProvider | null = null;

export function setModelProviderForTesting(provider: GenerativeModelProvider | null): void {
  customModelProvider = provider;
}

export function isCustomModelProviderActive(): boolean {
  return customModelProvider !== null;
}

export function clearCachedFirebaseClients(): void {
  cachedApp = null;
  cachedAppCheck = null;
  cachedAI = null;
  cachedCredentialsSignature = null;
}

export function resetFirebaseRuntimeCache(): void {
  clearCachedFirebaseClients();
  customModelProvider = null;
}

export function ensureFirebaseAI(cfg: FrontendEnv = getEffectiveEnv()): {
  app: FirebaseApp;
  appCheck: AppCheck | null;
  ai: AI;
} {
  if (!isFirebaseConfigured(cfg)) {
    throw new CloudCredentialsRequiredError();
  }

  const signature = `${cfg.firebase.apiKey}|${cfg.firebase.projectId}|${cfg.firebase.appId}|${cfg.firebase.recaptchaSiteKey}|${Boolean(cfg.firebase.appCheckDebug)}`;
  if (cachedCredentialsSignature && cachedCredentialsSignature !== signature) {
    cachedApp = null;
    cachedAppCheck = null;
    cachedAI = null;
  }

  if (!cachedApp) {
    const existingApps = getApps();
    const matchingExisting = existingApps.find(
      (a) =>
        a.options.apiKey === cfg.firebase.apiKey &&
        a.options.projectId === cfg.firebase.projectId &&
        a.options.appId === cfg.firebase.appId
    );

    if (matchingExisting) {
      cachedApp = matchingExisting;
    } else {
      const appName =
        existingApps.length === 0
          ? undefined
          : `gadgetos_${cfg.firebase.projectId}_${existingApps.length}`;
      cachedApp = initializeApp(
        {
          apiKey: cfg.firebase.apiKey,
          authDomain: cfg.firebase.authDomain || undefined,
          projectId: cfg.firebase.projectId,
          storageBucket: cfg.firebase.storageBucket || undefined,
          messagingSenderId: cfg.firebase.messagingSenderId || undefined,
          appId: cfg.firebase.appId,
        },
        appName
      );
    }
    cachedCredentialsSignature = signature;
  }

  if (!cachedAppCheck && typeof window !== 'undefined') {
    const host = window.location?.hostname ?? '';
    if (cfg.firebase.appCheckDebug && (host === 'localhost' || host === '127.0.0.1')) {
      (globalThis as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
        getOrCreateLocalAppCheckDebugToken(cfg.firebase.appCheckDebugToken);
    }
    if (cfg.firebase.recaptchaSiteKey) {
      try {
        cachedAppCheck = initializeAppCheck(cachedApp, {
          provider: new ReCaptchaEnterpriseProvider(cfg.firebase.recaptchaSiteKey),
          isTokenAutoRefreshEnabled: true,
        });
      } catch {
        // AppCheck already initialized on this FirebaseApp instance
      }
    }
  }

  if (!cachedAI) {
    cachedAI = getAI(cachedApp, { backend: new GoogleAIBackend() });
  }

  return { app: cachedApp, appCheck: cachedAppCheck, ai: cachedAI };
}

export function isTransientCloudModelError(err: unknown): boolean {
  const status = (err as { customErrorData?: { status?: number } })?.customErrorData?.status;
  if (status === 401 || status === 403 || status === 400) {
    return false;
  }
  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 429 ||
    status === 404
  ) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/App Check|API key not valid|\[401\b|\[403\b/i.test(msg)) {
    return false;
  }
  return /\[500|\b500\b|502|503|504|429|404|high demand|overloaded|unavailable|not found|quota/i.test(
    msg
  );
}

export function getCloudFailoverModels(cfg: FrontendEnv): string[] {
  const candidates = [
    cfg.architectModel === 'carbon-architect' ? '' : cfg.architectModel,
    'gemini-3.5-flash',
    cfg.fallbackModel,
    'gemini-3.5-flash-lite',
  ];
  const unique: string[] = [];
  for (const m of candidates) {
    const trimmed = m?.trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  return unique;
}

export async function generateCloudContentWithFailover(
  buildParamsForModel: (modelId: string) => ModelParams | HybridParams,
  promptInput: Parameters<GenerativeModel['generateContent']>[0],
  cfg: FrontendEnv = getEffectiveEnv()
): Promise<{
  result: Awaited<ReturnType<GenerativeModel['generateContent']>>;
  usedModel: string;
}> {
  const modelsToTry = customModelProvider ? [cfg.architectModel] : getCloudFailoverModels(cfg);
  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i += 1) {
    const candidateModel = modelsToTry[i];
    try {
      const model = resolveGenerativeModel(buildParamsForModel(candidateModel), cfg);
      const result = await model.generateContent(promptInput);
      return { result, usedModel: candidateModel };
    } catch (err) {
      lastError = err;
      const hasMoreCandidates = i < modelsToTry.length - 1;
      if (!hasMoreCandidates || !isTransientCloudModelError(err)) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Cloud inference failed.');
}

export function resolveGenerativeModel(
  params: ModelParams | HybridParams,
  cfg: FrontendEnv = getEffectiveEnv()
): GenerativeModel {
  if (customModelProvider) {
    return customModelProvider.getModel(params, cfg);
  }
  const { ai } = ensureFirebaseAI(cfg);
  return getGenerativeModel(ai, params);
}
