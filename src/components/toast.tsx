'use client';

import { createContext, useCallback, useContext, useState } from 'react';
import { Check, CircleAlert, X } from 'lucide-react';

type ToastEntry = { id: number; message: string; tone: 'success' | 'error' };
const ToastContext = createContext<(message: string, tone?: ToastEntry['tone']) => void>(() => undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastEntry[]>([]);
  const push = useCallback((message: string, tone: ToastEntry['tone'] = 'success') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 4200);
  }, []);
  return <ToastContext.Provider value={push}>{children}<div className="toast-region" aria-live="polite" aria-atomic="false">
    {items.map((item) => <div className={`toast toast-${item.tone}`} key={item.id} role="status">{item.tone === 'success' ? <Check size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}<span>{item.message}</span><button type="button" aria-label="关闭通知" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}><X size={15} /></button></div>)}
  </div></ToastContext.Provider>;
}

export function useToast() { return useContext(ToastContext); }
