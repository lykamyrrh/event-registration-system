// src/components/ToastContainer.tsx
import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle,
  X
} from 'lucide-react';
import {
  subscribeToasts,
  ToastPayload,
  ToastType
} from '../lib/toast';

interface ToastItem extends ToastPayload {
  exiting?: boolean;
}

const TOAST_STYLES: Record<
  ToastType,
  { border: string; bg: string; text: string; icon: React.ReactNode }
> = {
  success: {
    border: 'border-amber-500/40',
    bg: 'bg-slate-900',
    text: 'text-amber-400',
    icon: <CheckCircle2 className="w-4 h-4" />
  },
  error: {
    border: 'border-red-500/40',
    bg: 'bg-slate-900',
    text: 'text-red-400',
    icon: <AlertCircle className="w-4 h-4" />
  },
  info: {
    border: 'border-slate-600',
    bg: 'bg-slate-900',
    text: 'text-slate-300',
    icon: <Info className="w-4 h-4" />
  },
  warning: {
    border: 'border-gold-300/40',
    bg: 'bg-slate-900',
    text: 'text-gold-300',
    icon: <AlertTriangle className="w-4 h-4" />
  }
};

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    return subscribeToasts(newToast => {
      setToasts(prev => [...prev, newToast]);

      const duration = newToast.duration ?? 4000;
      window.setTimeout(() => {
        setToasts(prev =>
          prev.map(t => (t.id === newToast.id ? { ...t, exiting: true } : t))
        );
        window.setTimeout(() => {
          setToasts(prev => prev.filter(t => t.id !== newToast.id));
        }, 200); // match exit animation
      }, duration);
    });
  }, []);

  const dismiss = (id: string) => {
    setToasts(prev =>
      prev.map(t => (t.id === id ? { ...t, exiting: true } : t))
    );
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 200);
  };

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 sm:left-auto sm:right-4 sm:translate-x-0 z-[100] flex flex-col gap-2 w-[calc(100%-2rem)] sm:w-96 pointer-events-none"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map(t => {
        const s = TOAST_STYLES[t.type];
        return (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border ${s.border} ${s.bg} shadow-2xl px-4 py-3 flex items-start gap-3 animate-fadeIn ${
              t.exiting ? 'opacity-0 translate-x-2' : ''
            } transition-all duration-200`}
            role="status"
          >
            <span className={`mt-0.5 shrink-0 ${s.text}`}>{s.icon}</span>

            <div className="flex-1 min-w-0">
              <div className={`text-sm font-bold ${s.text} leading-tight`}>
                {t.title}
              </div>
              {t.description && (
                <div className="mt-0.5 text-xs text-slate-400 leading-relaxed">
                  {t.description}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="shrink-0 p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-slate-200 transition"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default ToastContainer;