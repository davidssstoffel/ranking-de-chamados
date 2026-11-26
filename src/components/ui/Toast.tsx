"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cx } from "./styles";

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const ToastContext = createContext<(kind: ToastKind, message: string) => void>(() => undefined);

/** Mensagens de confirmação/erro no canto da tela, que somem sozinhas. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = ++seq.current;
    setItems((list) => list.concat({ id, kind, message }).slice(-3));
    timers.current.push(
      setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), kind === "success" ? 3500 : 7000),
    );
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] w-[22rem] max-w-[calc(100vw-2rem)]" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={cx(
              "card mt-2 flex animate-fade-in items-start px-4 py-3 text-base shadow-lg",
              t.kind === "error" ? "border-alert-15/60" : t.kind === "info" ? "border-alert-60/60" : "border-ok/50",
            )}
          >
            {t.kind === "error" ? (
              <AlertTriangle className="mr-2 mt-0.5 h-5 w-5 flex-none text-alert-15" aria-hidden />
            ) : t.kind === "info" ? (
              <Info className="mr-2 mt-0.5 h-5 w-5 flex-none text-alert-60" aria-hidden />
            ) : (
              <CheckCircle2 className="mr-2 mt-0.5 h-5 w-5 flex-none text-ok" aria-hidden />
            )}
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
