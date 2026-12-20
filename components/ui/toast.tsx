"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { cn } from ".";

interface ToastItem {
  id: number;
  text: string;
  tone?: "default" | "danger";
  action?: { label: string; onClick: () => void };
}

const ToastContext = createContext<{ show: (t: Omit<ToastItem, "id">) => void } | null>(null);

export function useToast() {
  const v = useContext(ToastContext);
  if (!v) throw new Error("useToast outside ToastProvider");
  return v;
}

let nextId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const show = useCallback(
    (t: Omit<ToastItem, "id">) => {
      const id = nextId++;
      setItems((xs) => [...xs.slice(-2), { ...t, id }]);
      setTimeout(() => dismiss(id), t.action ? 10000 : 3000);
    },
    [dismiss],
  );
  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed inset-x-0 bottom-24 lg:bottom-6 z-50 flex flex-col items-center gap-2 px-4 pointer-events-none" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-3 shadow-lg max-w-md w-full",
              t.tone === "danger" ? "bg-danger text-white" : "bg-ink text-bg",
            )}
          >
            <span className="flex-1">{t.text}</span>
            {t.action && (
              <button
                className="min-h-12 px-3 font-bold underline"
                onClick={() => {
                  t.action!.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
