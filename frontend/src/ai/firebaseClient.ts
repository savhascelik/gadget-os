import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  type AI,
  type GenerativeModel,
  type HybridParams,
  type ModelParams,
} from 'firebase/ai';
import { env as baseFrontendEnv, isFirebaseConfigured, type FrontendEnv } from '../config/env';
import { getEffectiveEnv, loadRuntimeFirebaseOverrides } from '../config/runtimeKeys';

export const APPCHECK_DEBUG_TOKEN_STORAGE_KEY = 'gadgetos:appcheck_debug_token:v1';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let bootBoundDebugToken: string | null = null;

export function getOrCreateLocalAppCheckDebugToken(explicitToken?: string): string {
  const fallbackUuid = '8f4e2a90-7b3d-4c1a-9e8f-5d6c7b8a9e01';
  const candidateOverride =
    explicitToken?.trim() ||
    loadRuntimeFirebaseOverrides().appCheckDebugToken?.trim() ||
    baseFrontendEnv.firebase.appCheckDebugToken?.trim() ||
    '';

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

export function setLocalAppCheckDebugToken(rawToken: string): {
  valid: boolean;
  requiresReload: boolean;
  token: string;
} {
  const cleaned = rawToken.trim();
  if (!cleaned) {
    return { valid: true, requiresReload: false, token: getOrCreateLocalAppCheckDebugToken() };
  }
  if (!UUID_PATTERN.test(cleaned)) {
    return { valid: false, requiresReload: false, token: cleaned };
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(APPCHECK_DEBUG_TOKEN_STORAGE_KEY, cleaned);
    }
    (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = cleaned;
  } catch {
    // Ignore
  }
  const requiresReload = Boolean(
    bootBoundDebugToken && bootBoundDebugToken.toLowerCase() !== cleaned.toLowerCase()
  );
  return { valid: true, requiresReload, token: cleaned };
}

// Pre-bind debug token on localhost at module load BEFORE @firebase/app-check locks debugState!
if (typeof window !== 'undefined') {
  const bootHost = window.location?.hostname ?? '';
  if (bootHost === 'localhost' || bootHost === '127.0.0.1') {
    const bootOverrides = loadRuntimeFirebaseOverrides();
    if (bootOverrides.appCheckDebug !== false) {
      bootBoundDebugToken = getOrCreateLocalAppCheckDebugToken();
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
        bootBoundDebugToken;
    }
  }
}

export class CloudCredentialsRequiredError extends Error {
  public readonly code = 'CLOUD_CREDENTIALS_REQUIRED';

  constructor(message?: string) {
    super(
      message ??
        'Firebase AI Logic credentials are required in .env or Cloud AI Setup (VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).'
    );
    this.name = 'CloudCredentialsRequiredError';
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
    const isLocalhost = host === 'localhost' || host === '127.0.0.1';
    const shouldUseDebugToken =
      Boolean(cfg.firebase.appCheckDebug) || (isLocalhost && !cfg.firebase.recaptchaSiteKey);

    if (shouldUseDebugToken) {
      const debugUuid = getOrCreateLocalAppCheckDebugToken();
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = debugUuid;
    }

    if (shouldUseDebugToken || cfg.firebase.recaptchaSiteKey) {
      try {
        cachedAppCheck = initializeAppCheck(cachedApp, {
          provider: new ReCaptchaEnterpriseProvider(
            cfg.firebase.recaptchaSiteKey || 'localhost-debug-token-mode'
          ),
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
  if (status === 500 || status === 502 || status === 503 || status === 504 || status === 429 || status === 404) {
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

export async function testLiveCloudConnection(
  cfg: FrontendEnv = getEffectiveEnv()
): Promise<{ ok: true; model: string; reply: string }> {
  try {
    const { result, usedModel } = await generateCloudContentWithFailover(
      (modelId) => ({
        mode: InferenceMode.ONLY_IN_CLOUD,
        inCloudParams: { model: modelId },
      }),
      'Reply with the single word READY.',
      cfg
    );
    return {
      ok: true,
      model: usedModel,
      reply: result.response.text().trim() || 'READY',
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/App Check token is invalid/i.test(rawMsg) || /401|403/.test(rawMsg)) {
      const debugUuid = getOrCreateLocalAppCheckDebugToken(cfg.firebase.appCheckDebugToken);
      throw new Error(
        `Firebase App Check rejected localhost request (401). Ensure Debug Token (${debugUuid}) is added in Firebase Console -> App Check -> Apps -> ${cfg.firebase.projectId} Web App -> Manage debug tokens, then refresh the page (F5).`
      );
    }
    throw err;
  }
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
