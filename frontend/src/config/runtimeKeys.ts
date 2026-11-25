import { env, type FrontendEnv } from './env';

export const RUNTIME_FIREBASE_STORAGE_KEY = 'gadgetos:runtime_firebase_overrides:v1';

export interface RuntimeFirebaseOverrides {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  recaptchaSiteKey?: string;
  appCheckDebug?: boolean;
  appCheckDebugToken?: string;
  architectModel?: string;
}

type ConfigChangeListener = () => void;
const listeners = new Set<ConfigChangeListener>();

function notifyListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore listener faults
    }
  }
}

export function subscribeRuntimeConfigChanges(listener: ConfigChangeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadRuntimeFirebaseOverrides(): RuntimeFirebaseOverrides {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(RUNTIME_FIREBASE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const cleanStr = (key: string): string | undefined => {
      const v = parsed[key];
      return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
    };

    return {
      apiKey: cleanStr('apiKey'),
      authDomain: cleanStr('authDomain'),
      projectId: cleanStr('projectId'),
      storageBucket: cleanStr('storageBucket'),
      messagingSenderId: cleanStr('messagingSenderId'),
      appId: cleanStr('appId'),
      recaptchaSiteKey: cleanStr('recaptchaSiteKey'),
      appCheckDebug: typeof parsed.appCheckDebug === 'boolean' ? parsed.appCheckDebug : undefined,
      appCheckDebugToken: cleanStr('appCheckDebugToken'),
      architectModel: cleanStr('architectModel'),
    };
  } catch {
    return {};
  }
}

export function hasRuntimeFirebaseOverrides(): boolean {
  const overrides = loadRuntimeFirebaseOverrides();
  return Boolean(overrides.apiKey || overrides.projectId || overrides.appId);
}

export function saveRuntimeFirebaseOverrides(overrides: RuntimeFirebaseOverrides): void {
  const normalized: RuntimeFirebaseOverrides = {
    apiKey: overrides.apiKey?.trim() || undefined,
    authDomain: overrides.authDomain?.trim() || undefined,
    projectId: overrides.projectId?.trim() || undefined,
    storageBucket: overrides.storageBucket?.trim() || undefined,
    messagingSenderId: overrides.messagingSenderId?.trim() || undefined,
    appId: overrides.appId?.trim() || undefined,
    recaptchaSiteKey: overrides.recaptchaSiteKey?.trim() || undefined,
    appCheckDebug: overrides.appCheckDebug,
    appCheckDebugToken: overrides.appCheckDebugToken?.trim() || undefined,
    architectModel: overrides.architectModel?.trim() || undefined,
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RUNTIME_FIREBASE_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage restriction errors
  }
  notifyListeners();
}

export function clearRuntimeFirebaseOverrides(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RUNTIME_FIREBASE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
  notifyListeners();
}

export function getEffectiveEnv(baseEnv: FrontendEnv = env): FrontendEnv {
  const overrides = loadRuntimeFirebaseOverrides();
  if (
    !overrides.apiKey &&
    !overrides.authDomain &&
    !overrides.projectId &&
    !overrides.storageBucket &&
    !overrides.messagingSenderId &&
    !overrides.appId &&
    !overrides.recaptchaSiteKey &&
    overrides.appCheckDebug === undefined &&
    !overrides.appCheckDebugToken &&
    !overrides.architectModel
  ) {
    return baseEnv;
  }

  return {
    ...baseEnv,
    architectModel: overrides.architectModel ?? baseEnv.architectModel,
    firebase: {
      apiKey: overrides.apiKey ?? baseEnv.firebase.apiKey,
      authDomain: overrides.authDomain ?? baseEnv.firebase.authDomain,
      projectId: overrides.projectId ?? baseEnv.firebase.projectId,
      storageBucket: overrides.storageBucket ?? baseEnv.firebase.storageBucket,
      messagingSenderId: overrides.messagingSenderId ?? baseEnv.firebase.messagingSenderId,
      appId: overrides.appId ?? baseEnv.firebase.appId,
      recaptchaSiteKey: overrides.recaptchaSiteKey ?? baseEnv.firebase.recaptchaSiteKey,
      appCheckDebug: overrides.appCheckDebug ?? baseEnv.firebase.appCheckDebug,
      appCheckDebugToken: overrides.appCheckDebugToken ?? baseEnv.firebase.appCheckDebugToken,
    },
  };
}
