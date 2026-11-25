export type OsThemeMode = 'dark' | 'light';

export interface FrontendEnv {
  appName: string;
  appTagline: string;
  appDomain: string;
  defaultLocale: string;
  defaultTheme: OsThemeMode;
  apiBaseUrl: string;
  sandboxOrigin: string;
  firebase: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    storageBucket: string;
    messagingSenderId: string;
    appId: string;
    recaptchaSiteKey: string;
    appCheckDebug: boolean;
    appCheckDebugToken: string;
  };
  architectModel: string;
  fallbackModel: string;
  maxNanoSchemaFields: number;
  maxNanoInputChars: number;
  dailyCompileQuotaGuest: number;
}

export function assertActiveGeminiModel(modelId: string, label: string): void {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) {
    throw new Error(`Invalid configuration: ${label} must not be empty.`);
  }
  if (normalized.includes('gemini-2.5') || normalized.includes('gemini-1.5') || normalized.includes('gemini-2.0')) {
    throw new Error(
      `Deprecated model rejected in ${label}: "${modelId}". Configure an active model such as "gemini-3.8-flash" or "gemini-3.5-flash-lite".`
    );
  }
}

function readInt(raw: string | undefined, fallback: number, min = 1): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export function parseFrontendEnv(raw: Record<string, string | boolean | undefined>): FrontendEnv {
  const str = (key: string, fallback = ''): string => {
    const val = raw[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
    return fallback;
  };

  const architectModel = str('VITE_ARCHITECT_MODEL', 'gemini-3.8-flash');
  const fallbackModel = str('VITE_FALLBACK_MODEL', 'gemini-3.5-flash-lite');

  assertActiveGeminiModel(architectModel, 'VITE_ARCHITECT_MODEL');
  assertActiveGeminiModel(fallbackModel, 'VITE_FALLBACK_MODEL');

  const appCheckRaw = raw['VITE_APPCHECK_DEBUG'];
  const appCheckDebug =
    appCheckRaw === true ||
    (typeof appCheckRaw === 'string' && appCheckRaw.trim().toLowerCase() === 'true');

  const rawTheme = str('VITE_DEFAULT_THEME', 'dark').toLowerCase();
  const defaultTheme: OsThemeMode = rawTheme === 'light' ? 'light' : 'dark';

  return {
    appName: str('VITE_APP_NAME', 'GadgetOS'),
    appTagline: str(
      'VITE_APP_TAGLINE',
      'Cloud Gemini builds the app once. Local Gemini Nano runs it forever for $0.'
    ),
    appDomain: str('VITE_APP_DOMAIN', 'gadget-os.web.app'),
    defaultLocale: str('VITE_DEFAULT_LOCALE', 'en'),
    defaultTheme,
    apiBaseUrl: str('VITE_API_BASE_URL', '/api/v1').replace(/\/+$/, ''),
    sandboxOrigin: str('VITE_SANDBOX_ORIGIN', '').replace(/\/+$/, ''),
    firebase: {
      apiKey: str('VITE_FIREBASE_API_KEY', ''),
      authDomain: str('VITE_FIREBASE_AUTH_DOMAIN', ''),
      projectId: str('VITE_FIREBASE_PROJECT_ID', ''),
      storageBucket: str('VITE_FIREBASE_STORAGE_BUCKET', ''),
      messagingSenderId: str('VITE_FIREBASE_MESSAGING_SENDER_ID', ''),
      appId: str('VITE_FIREBASE_APP_ID', ''),
      recaptchaSiteKey: str('VITE_RECAPTCHA_SITE_KEY', ''),
      appCheckDebug,
      appCheckDebugToken: str('VITE_APPCHECK_DEBUG_TOKEN', ''),
    },
    architectModel,
    fallbackModel,
    maxNanoSchemaFields: readInt(
      typeof raw['VITE_MAX_NANO_SCHEMA_FIELDS'] === 'string' ? raw['VITE_MAX_NANO_SCHEMA_FIELDS'] : undefined,
      6,
      1
    ),
    maxNanoInputChars: readInt(
      typeof raw['VITE_MAX_NANO_INPUT_CHARS'] === 'string' ? raw['VITE_MAX_NANO_INPUT_CHARS'] : undefined,
      6000,
      256
    ),
    dailyCompileQuotaGuest: readInt(
      typeof raw['VITE_DAILY_COMPILE_QUOTA_GUEST'] === 'string' ? raw['VITE_DAILY_COMPILE_QUOTA_GUEST'] : undefined,
      20,
      1
    ),
  };
}

export function isFirebaseConfigured(cfg: FrontendEnv = env): boolean {
  return Boolean(cfg.firebase.apiKey && cfg.firebase.projectId && cfg.firebase.appId);
}

export const env: FrontendEnv = parseFrontendEnv(import.meta.env as Record<string, string | boolean | undefined>);
