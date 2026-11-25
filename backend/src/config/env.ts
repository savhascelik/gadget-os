import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface BackendEnv {
  appName: string;
  appTagline: string;
  appDomain: string;
  port: number;
  corsOrigin: string;
  sqliteDbPath: string;
  jwtSecret: string;
  architectModel: string;
  fallbackModel: string;
  maxNanoSchemaFields: number;
  maxNanoInputChars: number;
  dailyCompileQuotaGuest: number;
  judgeInviteCode: string;
  signupBonusCredits: number;
  judgeBonusCredits: number;
  guestBonusCredits: number;
  mediaStorageDir: string;
  serverGeminiApiKey: string;
  firebaseApiKey: string;
  firebaseProjectId: string;
  firebaseAppId: string;
  firebaseAppCheckDebugToken: string;
  adminUsername: string;
  adminEmail: string;
  adminPassword: string;
  carbonApiBaseUrl: string;
  carbonApiKey: string;
  carbonModelId: string;
  carbonDisplayName: string;
}

export function assertActiveGeminiModel(modelId: string, label: string): void {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) {
    throw new Error(`Invalid configuration: ${label} must not be empty.`);
  }
  if (
    normalized.includes('gemini-2.5') ||
    normalized.includes('gemini-1.5') ||
    normalized.includes('gemini-2.0')
  ) {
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

function readFloat(raw: string | undefined, fallback: number, min = 0): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseFloat(raw.trim());
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export function parseBackendEnv(raw: Record<string, string | undefined>): BackendEnv {
  const str = (key: string, altKey: string | null, fallback: string): string => {
    const primary = raw[key];
    if (primary && primary.trim().length > 0) return primary.trim();
    if (altKey) {
      const secondary = raw[altKey];
      if (secondary && secondary.trim().length > 0) return secondary.trim();
    }
    return fallback;
  };

  const architectModel = str('ARCHITECT_MODEL', 'VITE_ARCHITECT_MODEL', 'gemini-3.8-flash');
  const fallbackModel = str('FALLBACK_MODEL', 'VITE_FALLBACK_MODEL', 'gemini-3.5-flash-lite');
  const carbonModelId = str('CARBON_MODEL_ID', null, 'gemini-3.8-flash');

  assertActiveGeminiModel(architectModel, 'ARCHITECT_MODEL');
  assertActiveGeminiModel(fallbackModel, 'FALLBACK_MODEL');
  assertActiveGeminiModel(carbonModelId, 'CARBON_MODEL_ID');

  return {
    appName: str('APP_NAME', 'VITE_APP_NAME', 'GadgetOS'),
    appTagline: str(
      'APP_TAGLINE',
      'VITE_APP_TAGLINE',
      'Cloud Gemini builds the app once. Local Gemini Nano runs it forever for $0.'
    ),
    appDomain: str('APP_DOMAIN', 'VITE_APP_DOMAIN', 'gadget-os.web.app'),
    port: readInt(raw.PORT, 8787, 1),
    corsOrigin: str('CORS_ORIGIN', null, 'http://localhost:5173'),
    sqliteDbPath: str('SQLITE_DB_PATH', null, path.resolve(__dirname, '../../data/gadgetos.db')),
    jwtSecret: str('JWT_SECRET', null, 'gadgetos-local-dev-hmac-secret'),
    architectModel,
    fallbackModel,
    maxNanoSchemaFields: readInt(
      raw.MAX_NANO_SCHEMA_FIELDS ?? raw.VITE_MAX_NANO_SCHEMA_FIELDS,
      6,
      1
    ),
    maxNanoInputChars: readInt(raw.MAX_NANO_INPUT_CHARS ?? raw.VITE_MAX_NANO_INPUT_CHARS, 6000, 256),
    dailyCompileQuotaGuest: readInt(
      raw.DAILY_COMPILE_QUOTA_GUEST ?? raw.VITE_DAILY_COMPILE_QUOTA_GUEST,
      20,
      0
    ),
    judgeInviteCode: str('JUDGE_INVITE_CODE', null, 'GADGETOS-JUDGE-VIP-2026'),
    signupBonusCredits: readFloat(raw.SIGNUP_BONUS_CREDITS, 50, 0),
    judgeBonusCredits: readFloat(raw.JUDGE_BONUS_CREDITS, 1000, 0),
    guestBonusCredits: readFloat(raw.GUEST_BONUS_CREDITS, 0, 0),
    mediaStorageDir: str('MEDIA_STORAGE_DIR', null, path.resolve(__dirname, '../../data/media')),
    serverGeminiApiKey: str('SERVER_GEMINI_API_KEY', 'GEMINI_API_KEY', ''),
    firebaseApiKey: str('FIREBASE_API_KEY', 'VITE_FIREBASE_API_KEY', ''),
    firebaseProjectId: str('FIREBASE_PROJECT_ID', 'VITE_FIREBASE_PROJECT_ID', ''),
    firebaseAppId: str('FIREBASE_APP_ID', 'VITE_FIREBASE_APP_ID', ''),
    firebaseAppCheckDebugToken: str(
      'FIREBASE_APPCHECK_DEBUG_TOKEN',
      'VITE_APPCHECK_DEBUG_TOKEN',
      ''
    ),
    adminUsername: str('ADMIN_USERNAME', null, ''),
    adminEmail: str('ADMIN_EMAIL', null, ''),
    adminPassword: str('ADMIN_PASSWORD', null, ''),
    carbonApiBaseUrl: str(
      'CARBON_API_BASE_URL',
      null,
      'https://generativelanguage.googleapis.com/v1beta/openai'
    ),
    carbonApiKey: str('CARBON_API_KEY', null, ''),
    carbonModelId,
    carbonDisplayName: str('CARBON_DISPLAY_NAME', null, 'Carbon Ultra Architect'),
  };
}

export const env: BackendEnv = parseBackendEnv(process.env);
