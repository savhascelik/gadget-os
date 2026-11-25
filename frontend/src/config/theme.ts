import { useCallback, useEffect, useState } from 'react';
import { env, type OsThemeMode } from './env';
import { globalMeshBus } from '../runtime/meshBus';

export const OS_THEME_STORAGE_KEY = 'os_theme_preference';
const THEME_MESH_TOPIC = 'os.theme_changed';

type ThemeSubscriber = (theme: OsThemeMode) => void;
const subscribers = new Set<ThemeSubscriber>();

export function applyDocumentTheme(theme: OsThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
}

export function resolveStoredTheme(defaultTheme: OsThemeMode = env.defaultTheme): OsThemeMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(OS_THEME_STORAGE_KEY)?.trim().toLowerCase();
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    }
  } catch {
    // Ignore restricted storage
  }
  return defaultTheme;
}

export function setGlobalOsTheme(theme: OsThemeMode, broadcast = true): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OS_THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage errors
  }
  applyDocumentTheme(theme);
  for (const fn of subscribers) {
    try {
      fn(theme);
    } catch {
      // Ignore subscriber error
    }
  }
  if (broadcast) {
    globalMeshBus.emit(THEME_MESH_TOPIC, { theme });
  }
}

export function useOsTheme(defaultTheme: OsThemeMode = env.defaultTheme): {
  theme: OsThemeMode;
  setTheme: (next: OsThemeMode) => void;
  toggleTheme: () => void;
} {
  const [theme, setThemeState] = useState<OsThemeMode>(() =>
    resolveStoredTheme(defaultTheme)
  );

  useEffect(() => {
    const resolved = resolveStoredTheme(defaultTheme);
    setThemeState(resolved);
    applyDocumentTheme(resolved);
  }, [defaultTheme]);

  useEffect(() => {
    const onLocalChange: ThemeSubscriber = (next) => {
      setThemeState(next);
    };
    subscribers.add(onLocalChange);

    const unsubMesh = globalMeshBus.on(THEME_MESH_TOPIC, (payload) => {
      const next = (payload as { theme?: string } | null)?.theme;
      if (next === 'dark' || next === 'light') {
        applyDocumentTheme(next);
        setThemeState(next);
      }
    });

    return () => {
      subscribers.delete(onLocalChange);
      unsubMesh();
    };
  }, []);

  const setTheme = useCallback((next: OsThemeMode) => {
    setGlobalOsTheme(next, true);
  }, []);

  const toggleTheme = useCallback(() => {
    const current = resolveStoredTheme(defaultTheme);
    setGlobalOsTheme(current === 'dark' ? 'light' : 'dark', true);
  }, [defaultTheme]);

  return { theme, setTheme, toggleTheme };
}
