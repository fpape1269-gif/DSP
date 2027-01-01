import { useEffect, useState } from 'react';
import type { ThemeMode } from '../lib/types';

const THEME_STORAGE_KEY = 'dsp_dasp_theme';
const TTS_RATE_STORAGE_KEY = 'dsp_dasp_tts_rate';

export function readStoredTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors (private browsing)
  }
  return 'light';
}

export function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#000000' : '#047857');
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(() => readStoredTheme());

  useEffect(() => {
    applyThemeToDom(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
  };

  const toggleTheme = () => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggleTheme,
  };
}

export function readStoredTtsRate(): number {
  try {
    const saved = Number(window.localStorage.getItem(TTS_RATE_STORAGE_KEY));
    if ([0.85, 1, 1.25, 1.5].includes(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 1;
}

export function writeStoredTtsRate(rate: number): void {
  try {
    window.localStorage.setItem(TTS_RATE_STORAGE_KEY, String(rate));
  } catch {
    // Ignore storage errors
  }
}
