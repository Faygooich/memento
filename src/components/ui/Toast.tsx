import { CircleCheck, TriangleAlert, X } from "@/components/icons";
import { createContext, use, useCallback, useRef, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";

interface Toast {
  id: number;
  kind: "success" | "error";
  text: string;
  leaving?: boolean;
}
interface ToastApi {
  success(text: string): void;
  error(reason: unknown): void;
}

const ToastContext = createContext<ToastApi | null>(null);

const LIFETIME_MS = { success: 4000, error: 8000 };
/** Чуть дольше, чем анимация ухода в toast-motion. */
const LEAVE_MS = 200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((items) => items.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((items) => items.filter((t) => t.id !== id)), LEAVE_MS);
  }, []);
  const push = useCallback(
    (kind: Toast["kind"], text: string) => {
      const id = nextId.current++;
      setToasts((items) => [...items.slice(-2), { id, kind, text }]);
      setTimeout(() => dismiss(id), LIFETIME_MS[kind]);
    },
    [dismiss],
  );
  const [api] = useState<ToastApi>(() => ({
    success: (text) => push("success", text),
    error: (reason) => push("error", typeof reason === "string" ? reason : errorMessage(reason)),
  }));

  return (
    <ToastContext value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 bottom-20 z-60 flex flex-col items-center gap-2 md:bottom-6"
      >
        {toasts.map((toast) => {
          const Icon = toast.kind === "success" ? CircleCheck : TriangleAlert;
          return (
            <div
              key={toast.id}
              data-leaving={toast.leaving || undefined}
              className="toast-motion pointer-events-auto flex max-w-md items-center gap-3 strip py-2 pr-3 pl-6 text-bg [--strip:var(--ink)]"
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Скрыть сообщение"
                className="grid size-9 place-items-center rounded-control hover:bg-bg/15"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastApi {
  const api = use(ToastContext);
  if (!api) throw new Error("useToast вне ToastProvider");
  return api;
}
