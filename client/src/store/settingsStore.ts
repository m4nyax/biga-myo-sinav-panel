import { create } from 'zustand';
import type { ExamTermDTO, InstitutionSettingsDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';

interface SettingsState {
  settings: InstitutionSettingsDTO | null;
  terms: ExamTermDTO[];
  activeTermId: number | null;
  sidebarCollapsed: boolean;
  fetchSettings: () => Promise<void>;
  fetchPublicBranding: () => Promise<void>;
  fetchTerms: () => Promise<void>;
  updateSettings: (patch: Partial<InstitutionSettingsDTO>) => Promise<InstitutionSettingsDTO>;
  uploadCustomLogo: (slot: 'light' | 'dark' | 'print', dataUrl: string | null) => Promise<InstitutionSettingsDTO>;
  setActiveTermId: (termId: number | null) => void;
  toggleSidebar: () => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: null,
  terms: [],
  activeTermId: null,
  sidebarCollapsed: false,

  fetchSettings: async () => {
    try {
      const { settings } = await apiFetch<{ settings: InstitutionSettingsDTO }>('/api/settings');
      set({ settings });
    } catch {
      // ignore if unauthenticated
    }
  },

  fetchPublicBranding: async () => {
    try {
      const pub = await apiFetch<{
        institution_name: string;
        university_name: string;
        logo_mode: 'redesigned' | 'original';
        custom_logo_light: string | null;
        custom_logo_dark: string | null;
      }>('/api/settings/public');
      set((state) => ({
        settings: state.settings
          ? { ...state.settings, ...pub }
          : {
              id: 1,
              institution_name: pub.institution_name,
              university_name: pub.university_name,
              logo_mode: pub.logo_mode,
              custom_logo_light: pub.custom_logo_light,
              custom_logo_dark: pub.custom_logo_dark,
              custom_logo_print: null,
              show_studio_credit_in_docs: false,
              default_doc_theme: 'corporate',
              default_rules_text: '',
              signatories: [],
              max_exams_per_day_soft: 2,
              min_rest_minutes: 15,
              updated_at: '',
            },
      }));
    } catch {
      // ignore
    }
  },

  fetchTerms: async () => {
    try {
      const { terms } = await apiFetch<{ terms: ExamTermDTO[] }>('/api/terms');
      const active = terms.find((t) => t.is_active) ?? terms[0] ?? null;
      set({ terms, activeTermId: active ? active.id : null });
    } catch {
      // ignore
    }
  },

  updateSettings: async (patch) => {
    const { settings } = await apiFetch<{ settings: InstitutionSettingsDTO }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    set({ settings });
    return settings;
  },

  uploadCustomLogo: async (slot, dataUrl) => {
    const { settings } = await apiFetch<{ settings: InstitutionSettingsDTO }>('/api/settings/logo', {
      method: 'POST',
      body: JSON.stringify({ slot, dataUrl }),
    });
    set({ settings });
    return settings;
  },

  setActiveTermId: (termId) => set({ activeTermId: termId }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
}));
