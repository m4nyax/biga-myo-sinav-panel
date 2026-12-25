import { create } from 'zustand';
import type { UserDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';
import { useThemeStore } from './themeStore';
import { useSettingsStore } from './settingsStore';

interface AuthState {
  user: UserDTO | null;
  initialized: boolean;
  loading: boolean;
  fetchMe: () => Promise<void>;
  login: (email_or_username: string, password: string) => Promise<UserDTO>;
  register: (payload: {
    full_name: string;
    title?: string | null;
    department_id?: number | null;
    email_or_username: string;
    password: string;
  }) => Promise<UserDTO>;
  logout: () => Promise<void>;
  setUser: (user: UserDTO) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  initialized: false,
  loading: false,

  fetchMe: async () => {
    set({ loading: true });
    try {
      const { user } = await apiFetch<{ user: UserDTO }>('/api/auth/me');
      set({ user, initialized: true, loading: false });
      if (user.theme_pref) {
        useThemeStore.getState().setTheme(user.theme_pref, false);
      }
    } catch {
      set({ user: null, initialized: true, loading: false });
    }
  },

  login: async (email_or_username, password) => {
    const { user } = await apiFetch<{ user: UserDTO }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email_or_username, password }),
    });
    set({ user, initialized: true });
    if (user.theme_pref) {
      useThemeStore.getState().setTheme(user.theme_pref, false);
    }
    return user;
  },

  register: async (payload) => {
    const { user } = await apiFetch<{ user: UserDTO }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    set({ user, initialized: true });
    return user;
  },

  logout: async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    useSettingsStore.getState().reset();
    set({ user: null });
  },

  setUser: (user) => set({ user }),
}));
