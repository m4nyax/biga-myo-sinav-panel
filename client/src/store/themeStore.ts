import { create } from 'zustand';
import type { ThemePref } from '@sinav-panel/shared';

const STORAGE_KEY = 'bmyo_theme';

function getInitialTheme(): ThemePref {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

function applyThemeToDom(theme: ThemePref): void {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

interface ThemeState {
  theme: ThemePref;
  setTheme: (theme: ThemePref, syncToServer?: boolean) => void;
  toggleTheme: (syncToServer?: boolean) => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: getInitialTheme(),
  setTheme: (theme, syncToServer = true) => {
    applyThemeToDom(theme);
    set({ theme });
    if (syncToServer) {
      fetch('/api/auth/me/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ theme_pref: theme }),
      }).catch(() => {});
    }
  },
  toggleTheme: (syncToServer = true) => {
    const next: ThemePref = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next, syncToServer);
  },
}));
