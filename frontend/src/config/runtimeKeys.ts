import { env, type FrontendEnv } from './env';

export const RUNTIME_FIREBASE_STORAGE_KEY = 'gadgetos:runtime_model_preferences:v2';
const LEGACY_RUNTIME_STORAGE_KEY = 'gadgetos:runtime_firebase_overrides:v1';

export interface RuntimeFirebaseOverrides {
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
    const raw =
      localStorage.getItem(RUNTIME_FIREBASE_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_RUNTIME_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const modelVal = parsed.architectModel;
    const architectModel =
      typeof modelVal === 'string' && modelVal.trim().length > 0 ? modelVal.trim() : undefined;

    return { architectModel };
  } catch {
    return {};
  }
}

export function saveRuntimeFirebaseOverrides(overrides: RuntimeFirebaseOverrides): void {
  const normalized: RuntimeFirebaseOverrides = {
    architectModel: overrides.architectModel?.trim() || undefined,
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_RUNTIME_STORAGE_KEY);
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
      localStorage.removeItem(LEGACY_RUNTIME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
  notifyListeners();
}

export function getEffectiveEnv(baseEnv: FrontendEnv = env): FrontendEnv {
  const overrides = loadRuntimeFirebaseOverrides();
  if (!overrides.architectModel) {
    return baseEnv;
  }

  return {
    ...baseEnv,
    architectModel: overrides.architectModel,
  };
}
