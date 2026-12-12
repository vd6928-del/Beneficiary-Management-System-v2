/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export type ToastType = 'success' | 'error';

interface ToastState {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (type: ToastType, message: string) => void;
  dismissToast: () => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const SUCCESS_DURATION_MS = 4000;
const ERROR_DURATION_MS = 7000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: ToastType, message: string) => {
    const clean = String(message || '').trim();
    if (!clean) return;
    setToast({
      id: Date.now() + Math.random(),
      type,
      message: clean,
    });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const duration =
      toast.type === 'error' ? ERROR_DURATION_MS : SUCCESS_DURATION_MS;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}

      {toast && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-2rem)] max-w-md pointer-events-none flex justify-center"
          role="status"
          aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
        >
          <div
            key={toast.id}
            className={`toast-snackbar-enter pointer-events-auto w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-2xl border text-xs font-semibold backdrop-blur-sm ${
              toast.type === 'success'
                ? 'bg-slate-900/95 border-emerald-500/50 text-white'
                : 'bg-rose-950/95 border-rose-400/50 text-white'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
              )}
              <span className="leading-snug break-words">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
