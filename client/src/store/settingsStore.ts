import { create } from 'zustand';
import type { AuditLogDTO, DashboardSummaryDTO, ExamTermDTO, InstitutionSettingsDTO } from '@sinav-panel/shared';
import { apiFetch } from '../lib/api';

const TERM_STORAGE_KEY = 'bmyo_active_term_id';

function readSavedTermId(): number | null {
  try {
    const raw = sessionStorage.getItem(TERM_STORAGE_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function saveTermId(id: number | null): void {
  try {
    if (id) sessionStorage.setItem(TERM_STORAGE_KEY, String(id));
    else sessionStorage.removeItem(TERM_STORAGE_KEY);
  } catch {
    // ignore
  }
}

interface SettingsState {
  settings: InstitutionSettingsDTO | null;
  terms: ExamTermDTO[];
  termsLoaded: boolean;
  activeTermId: number | null;
  sidebarCollapsed: boolean;
  conflictsCount: number;
  warningsCount: number;
  recentLogs: AuditLogDTO[];
  fetchSettings: () => Promise<void>;
  fetchPublicBranding: () => Promise<void>;
  fetchTerms: () => Promise<void>;
  fetchLiveStatus: (termId?: number | null) => Promise<void>;
  updateSettings: (patch: Partial<InstitutionSettingsDTO>) => Promise<InstitutionSettingsDTO>;
  uploadCustomLogo: (slot: 'light' | 'dark' | 'print', dataUrl: string | null) => Promise<InstitutionSettingsDTO>;
  setActiveTermId: (termId: number | null) => void;
  toggleSidebar: () => void;
  reset: () => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: null,
  terms: [],
  termsLoaded: false,
  activeTermId: readSavedTermId(),
  sidebarCollapsed: false,
  conflictsCount: 0,
  warningsCount: 0,
  recentLogs: [],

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
      const currentId = get().activeTermId;
      const stillValid = currentId && terms.some((t) => t.id === currentId);
      const active = stillValid
        ? terms.find((t) => t.id === currentId)!
        : terms.find((t) => t.is_active) ?? terms[0] ?? null;
      const resolvedId = active ? active.id : null;
      saveTermId(resolvedId);
      set({ terms, termsLoaded: true, activeTermId: resolvedId });
    } catch {
      set({ termsLoaded: true });
    }
  },

  fetchLiveStatus: async (termId) => {
    try {
      const targetId = termId !== undefined ? termId : get().activeTermId;
      const q = targetId ? `?termId=${targetId}` : '';
      const sum = await apiFetch<DashboardSummaryDTO>(`/api/dashboard/summary${q}`);
      set({
        conflictsCount: sum.conflictsCount,
        warningsCount: sum.warningsCount,
        recentLogs: sum.recentLogs || [],
      });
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

  setActiveTermId: (termId) => {
    saveTermId(termId);
    set({ activeTermId: termId });
    get().fetchLiveStatus(termId);
  },
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  reset: () => {
    saveTermId(null);
    set({
      terms: [],
      termsLoaded: false,
      activeTermId: null,
      conflictsCount: 0,
      warningsCount: 0,
      recentLogs: [],
    });
  },
}));
