import { useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY, parseTheme, syncThemeColor, type Theme, type ThemePreference } from './theme-preference.ts';

export { THEME_STORAGE_KEY, parseTheme, type Theme, type ThemePreference };

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';
const storedListeners = new Set<() => void>();
let fallbackStoredTheme: Theme | null = null;

export function readStoredTheme(): Theme | null {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY)) ?? fallbackStoredTheme;
  } catch {
    return fallbackStoredTheme;
  }
}

export function writeStoredTheme(theme: Theme | null): void {
  try {
    if (theme === null) {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
    fallbackStoredTheme = null;
  } catch {
    // ストレージが使えない環境ではメモリ上の切り替えだけを維持する。
    fallbackStoredTheme = theme;
  }
}

export function readSystemTheme(): Theme {
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? 'dark' : 'light';
}

export function resolveTheme(stored: Theme | null, system: Theme): Theme {
  return stored ?? system;
}

export function applyThemePreference(stored: Theme | null): void {
  if (stored) {
    document.documentElement.dataset.theme = stored;
  } else {
    delete document.documentElement.dataset.theme;
  }
  syncThemeColor(stored);
}

export function initTheme(): void {
  applyThemePreference(readStoredTheme());
}

function subscribeSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_MEDIA_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function subscribeStoredTheme(onChange: () => void): () => void {
  storedListeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      fallbackStoredTheme = null;
      applyThemePreference(readStoredTheme());
      onChange();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    storedListeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function useTheme(): {
  theme: Theme;
  preference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
} {
  const stored = useSyncExternalStore(subscribeStoredTheme, readStoredTheme);
  const system = useSyncExternalStore(subscribeSystemTheme, readSystemTheme);

  const setThemePreference = (preference: ThemePreference) => {
    const next = preference === 'system' ? null : preference;
    writeStoredTheme(next);
    applyThemePreference(next);
    for (const listener of storedListeners) listener();
  };

  return { theme: resolveTheme(stored, system), preference: stored ?? 'system', setThemePreference };
}
