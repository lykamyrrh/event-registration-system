// src/lib/toast.ts

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastPayload {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
  duration?: number;
}

type Listener = (toast: ToastPayload) => void;

const listeners = new Set<Listener>();

const emit = (toast: Omit<ToastPayload, 'id'>) => {
  const payload: ToastPayload = {
    id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    duration: 4000,
    ...toast
  };
  listeners.forEach(l => l(payload));
  return payload.id;
};

export const subscribeToasts = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const toast = {
  success: (title: string, description?: string) =>
    emit({ type: 'success', title, description }),
  error: (title: string, description?: string) =>
    emit({ type: 'error', title, description, duration: 6000 }),
  info: (title: string, description?: string) =>
    emit({ type: 'info', title, description }),
  warning: (title: string, description?: string) =>
    emit({ type: 'warning', title, description, duration: 5000 })
};