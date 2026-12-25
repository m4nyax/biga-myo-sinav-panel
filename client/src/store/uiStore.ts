import { create } from 'zustand';

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ActiveConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

interface UiState {
  toasts: ToastItem[];
  confirmState: ActiveConfirm | null;
  pushToast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: number) => void;
  openConfirm: (options: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (value: boolean) => void;
}

let nextToastId = 1;

export const useUiStore = create<UiState>((set, get) => ({
  toasts: [],
  confirmState: null,

  pushToast: (kind, message) => {
    const id = nextToastId++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, kind === 'error' ? 5000 : 3500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  openConfirm: (options) =>
    new Promise<boolean>((resolve) => {
      set({ confirmState: { ...options, resolve } });
    }),

  resolveConfirm: (value) => {
    const cur = get().confirmState;
    if (cur) cur.resolve(value);
    set({ confirmState: null });
  },
}));

export const toast = {
  success: (msg: string) => useUiStore.getState().pushToast('success', msg),
  error: (msg: string) => useUiStore.getState().pushToast('error', msg),
  info: (msg: string) => useUiStore.getState().pushToast('info', msg),
};

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return useUiStore.getState().openConfirm(options);
}
