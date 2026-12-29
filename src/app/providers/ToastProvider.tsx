import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { storageWarning } from '@/data/repositories';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    window.clearTimeout(timersRef.current.get(id));
    timersRef.current.delete(id);
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
      setToasts((prev) => {
        // Toasts pushed out of the visible stack must not leave their timers behind.
        prev.slice(0, Math.max(0, prev.length - 3)).forEach((old) => {
          window.clearTimeout(timersRef.current.get(old.id));
          timersRef.current.delete(old.id);
        });
        return [...prev.slice(-3), { id, message, tone }];
      });
      timersRef.current.set(id, window.setTimeout(() => dismiss(id), 3600));
    },
    [dismiss],
  );

  useEffect(() => {
    if (storageWarning) showToast(storageWarning, 'danger');
    const onRejection = (e: PromiseRejectionEvent) => {
      const text = e.reason instanceof Error ? e.reason.message : '';
      showToast(/[\u0600-\u06FF]/.test(text) ? text : 'عملیات ناموفق بود.', 'danger');
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, [showToast]);

  const value = useMemo(() => ({ showToast }), [showToast]);

  const renderIcon = (tone: ToastTone) => {
    switch (tone) {
      case 'success':
        return <CheckCircle2 size={18} color="var(--sh-success-text)" />;
      case 'warning':
        return <AlertTriangle size={18} color="var(--sh-warning-text)" />;
      case 'danger':
        return <XCircle size={18} color="var(--sh-danger-text)" />;
      default:
        return <Info size={18} color="var(--sh-brand-600)" />;
    }
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="sh-toast-stack" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`sh-toast sh-toast--${toast.tone}`}>
            {renderIcon(toast.tone)}
            <span style={{ flex: 1 }}>{toast.message}</span>
            <button
              type="button"
              className="sh-icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => dismiss(toast.id)}
              aria-label="بستن اعلان"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
